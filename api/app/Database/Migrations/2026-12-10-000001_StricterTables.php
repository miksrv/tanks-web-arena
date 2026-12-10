<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

/**
 * The tables made stricter and ready for what comes next (progression, bans, looking into who plays):
 *
 * - `battles.source`, `battles.mode` and `battles.outcome` are ENUMs (`App\Enums`): a row can no longer hold a word
 *   the game does not know. A mode or an outcome nobody knows is kept as none (null), so the columns may be null;
 * - `players.status` (ENUM): `active` or `banned`;
 * - who a player is: the address and the browser (`ip`, `user_agent`) a player and each of their sessions were last
 *   seen from, and when (`seen_at`, Unix s). They tell a stranger's guest from one's own, and say which guests and
 *   sessions are long dead;
 * - `battles.battle_id` is indexed: the people of one network battle are found by it;
 * - `players.offline_until`, `battles.score` and `battles.support` can no longer be null: MySQL made them so when
 *   they were added, though nothing ever leaves them empty.
 *
 * MySQL and MariaDB take all of it as changes of the tables. SQLite (a developer's machine and the tests) cannot
 * change a column, and the framework's way of building a table anew loses what a foreign key does on a delete (the
 * `DropSurvived` migration did that to `battles`), so there the three tables are built anew here and their rows
 * copied: the foreign keys come out whole again. An ENUM is there a text column with a check of its words.
 */
class StricterTables extends Migration
{
    private const SOURCES  = ['local', 'offline', 'server'];
    private const MODES    = ['skirmish', 'standard', 'encounter', 'assault', 'frontline', 'breakthrough'];
    private const OUTCOMES = ['destroyed', 'capture', 'time', 'defended', 'reserves', 'points', 'broken', 'left'];
    private const STATUSES = ['active', 'banned'];

    /** What both a player and a session get: where they were last seen from. */
    private const SEEN = [
        // Long enough for IPv6
        'ip'         => ['type' => 'VARCHAR', 'constraint' => 45, 'null' => true],
        'user_agent' => ['type' => 'VARCHAR', 'constraint' => 255, 'null' => true],
        // Unix time, s. Null: not seen since this migration
        'seen_at'    => ['type' => 'INT', 'unsigned' => true, 'null' => true],
    ];

    public function up(): void
    {
        if ($this->db->DBDriver === 'SQLite3') {
            $this->rebuild();

            return;
        }

        // MySQL keeps every step made before one that failed: each is safe to make again, so the migration can be re-run
        if (! $this->db->fieldExists('status', 'players')) {
            $this->forge->addColumn('players', ['status' => self::enum(self::STATUSES, 'active')] + self::SEEN);
        }
        if (! $this->db->fieldExists('seen_at', 'sessions')) {
            $this->forge->addColumn('sessions', self::SEEN);
        }

        // Words the lists do not have (none are expected) must go before the columns stop taking them
        $this->forge->modifyColumn('battles', [
            'mode'    => ['type' => 'VARCHAR', 'constraint' => 16, 'null' => true],
            'outcome' => ['type' => 'VARCHAR', 'constraint' => 16, 'null' => true],
        ]);
        $battles = $this->db->table('battles');
        $battles->whereNotIn('mode', self::MODES)->set('mode', null)->update();
        $battles->whereNotIn('outcome', self::OUTCOMES)->set('outcome', null)->update();
        $battles->whereNotIn('source', self::SOURCES)->set('source', 'local')->update();
        $battles->where('score', null)->set('score', 0)->update();
        $battles->where('support', null)->set('support', 0)->update();
        $this->db->table('players')->where('offline_until', null)->set('offline_until', 0)->update();

        // A column changed or added is null-able on MySQL unless it is told not to be
        $count = ['type' => 'INT', 'unsigned' => true, 'default' => 0, 'null' => false];
        $this->forge->modifyColumn('battles', [
            'source'  => self::enum(self::SOURCES),
            'mode'    => self::enum(self::MODES, null),
            'outcome' => self::enum(self::OUTCOMES, null),
            'score'   => $count,
            'support' => $count,
        ]);
        $this->forge->modifyColumn('players', ['offline_until' => $count]);
        if (! array_key_exists('battles_battle_id', $this->db->getIndexData('battles'))) {
            $this->forge->addKey('battle_id', false, false, 'battles_battle_id');
            $this->forge->processIndexes('battles');
        }
    }

    public function down(): void
    {
        // SQLite changes or drops a column by building the table anew: see `AddAccounts::withoutRewrites`
        $sqlite = $this->db->DBDriver === 'SQLite3';
        if ($sqlite) {
            $this->db->query('PRAGMA legacy_alter_table = ON');
        }

        // Out of the ENUMs first: they would not take the empty word
        $this->forge->modifyColumn('battles', [
            'mode'    => ['type' => 'VARCHAR', 'constraint' => 16, 'null' => true],
            'outcome' => ['type' => 'VARCHAR', 'constraint' => 16, 'null' => true],
        ]);
        $battles = $this->db->table('battles');
        $battles->where('mode', null)->set('mode', '')->update();
        $battles->where('outcome', null)->set('outcome', '')->update();
        $this->forge->modifyColumn('battles', [
            'source'  => ['type' => 'VARCHAR', 'constraint' => 8, 'null' => false],
            'mode'    => ['type' => 'VARCHAR', 'constraint' => 16, 'null' => false],
            'outcome' => ['type' => 'VARCHAR', 'constraint' => 16, 'default' => '', 'null' => false],
        ]);
        $this->forge->dropKey('battles', 'battles_battle_id', false);

        $this->forge->dropColumn('players', ['status', ...array_keys(self::SEEN)]);
        $this->forge->dropColumn('sessions', array_keys(self::SEEN));

        if ($sqlite) {
            $this->db->query('PRAGMA legacy_alter_table = OFF');
        }
    }

    /**
     * @param list<string> $values
     * @param string|false|null $default false: the column has no default and is never null; null: it may be null
     *
     * @return array<string, mixed>
     */
    private static function enum(array $values, string|false|null $default = false): array
    {
        $field = ['type' => 'ENUM', 'constraint' => $values, 'null' => $default === null];

        return is_string($default) ? $field + ['default' => $default] : $field;
    }

    /** SQLite: the three tables as they stand after this migration, built anew, with the rows of the old ones. */
    private function rebuild(): void
    {
        $tables = ['players', 'sessions', 'battles'];

        $this->db->query('PRAGMA foreign_keys = OFF');
        // The old tables step aside under other names, without the foreign keys of one another following them
        $this->db->query('PRAGMA legacy_alter_table = ON');

        foreach ($tables as $table) {
            $name    = $this->db->prefixTable($table);
            $indexes = $this->db->query(
                "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL",
                [$name],
            )->getResultArray();

            // An index's name is the database's, not the table's: the new table could not have its own
            foreach ($indexes as $index) {
                $this->db->query('DROP INDEX ' . $this->db->escapeIdentifiers($index['name']));
            }
            $this->forge->renameTable($table, $table . '_old');
        }
        $this->db->query('PRAGMA legacy_alter_table = OFF');

        $this->createPlayers();
        $this->createSessions();
        $this->createBattles();

        $this->copy(
            'players',
            ['id', 'created_at', 'name', 'name_key', 'email', 'password_hash', 'registered_at'],
            ['offline_until' => 'COALESCE(offline_until, 0)'],
        );
        $this->copy('sessions', ['id', 'player_id', 'token_hash', 'created_at']);
        $this->copy(
            'battles',
            [
                'id', 'battle_id', 'player_id', 'vehicle', 'started_at', 'ended_at', 'result', 'kills', 'damage',
                'taken', 'assist', 'blocked', 'spots', 'shots', 'hits', 'pens', 'medals',
            ],
            [
                'source'  => 'CASE WHEN source IN (' . self::listed(self::SOURCES) . ") THEN source ELSE 'local' END",
                'mode'    => 'CASE WHEN mode IN (' . self::listed(self::MODES) . ') THEN mode END',
                'outcome' => 'CASE WHEN outcome IN (' . self::listed(self::OUTCOMES) . ') THEN outcome END',
                'score'   => 'COALESCE(score, 0)',
                'support' => 'COALESCE(support, 0)',
            ],
        );

        foreach (array_reverse($tables) as $table) {
            $this->forge->dropTable($table . '_old');
        }
        $this->db->query('PRAGMA foreign_keys = ON');
    }

    /**
     * @param list<string>          $same    columns copied as they are
     * @param array<string, string> $changed column → the expression that reads it from the old table
     */
    private function copy(string $table, array $same, array $changed = []): void
    {
        $name    = $this->db->prefixTable($table);
        $columns = implode(', ', [...$same, ...array_keys($changed)]);
        $values  = implode(', ', [...$same, ...array_values($changed)]);

        $this->db->query("INSERT INTO {$name} ({$columns}) SELECT {$values} FROM {$name}_old");
    }

    /** @param list<string> $words */
    private static function listed(array $words): string
    {
        return "'" . implode("', '", $words) . "'";
    }

    private function createPlayers(): void
    {
        $this->forge->addField([
            'id'            => ['type' => 'CHAR', 'constraint' => 32],
            'created_at'    => ['type' => 'INT', 'unsigned' => true],
            'name'          => ['type' => 'VARCHAR', 'constraint' => 20, 'null' => true],
            'name_key'      => ['type' => 'VARCHAR', 'constraint' => 20, 'null' => true],
            'email'         => ['type' => 'VARCHAR', 'constraint' => 254, 'null' => true],
            'password_hash' => ['type' => 'VARCHAR', 'constraint' => 255, 'null' => true],
            'registered_at' => ['type' => 'INT', 'unsigned' => true, 'null' => true],
            'offline_until' => ['type' => 'INT', 'unsigned' => true, 'default' => 0],
            'status'        => self::enum(self::STATUSES, 'active'),
        ] + self::SEEN);
        $this->forge->addPrimaryKey('id');
        $this->forge->addUniqueKey('name_key', 'players_name_key');
        $this->forge->addUniqueKey('email', 'players_email');
        $this->forge->createTable('players');
    }

    private function createSessions(): void
    {
        $this->forge->addField([
            'id'         => ['type' => 'BIGINT', 'unsigned' => true, 'auto_increment' => true],
            'player_id'  => ['type' => 'CHAR', 'constraint' => 32],
            'token_hash' => ['type' => 'CHAR', 'constraint' => 64],
            'created_at' => ['type' => 'INT', 'unsigned' => true],
        ] + self::SEEN);
        $this->forge->addPrimaryKey('id');
        $this->forge->addUniqueKey('token_hash');
        $this->forge->addKey('player_id');
        $this->forge->addForeignKey('player_id', 'players', 'id', 'CASCADE', 'CASCADE');
        $this->forge->createTable('sessions');
    }

    private function createBattles(): void
    {
        $count = static fn (string $type): array => ['type' => $type, 'unsigned' => true, 'default' => 0];

        $this->forge->addField([
            'id'         => ['type' => 'BIGINT', 'unsigned' => true, 'auto_increment' => true],
            'battle_id'  => ['type' => 'VARCHAR', 'constraint' => 40],
            'player_id'  => ['type' => 'CHAR', 'constraint' => 32],
            'source'     => self::enum(self::SOURCES),
            'vehicle'    => ['type' => 'VARCHAR', 'constraint' => 32],
            'mode'       => self::enum(self::MODES, null),
            'started_at' => ['type' => 'INT', 'unsigned' => true],
            'ended_at'   => ['type' => 'INT', 'unsigned' => true, 'null' => true],
            'result'     => ['type' => 'TINYINT', 'default' => -1],
            'outcome'    => self::enum(self::OUTCOMES, null),
            'kills'      => $count('SMALLINT'),
            'damage'     => $count('INT'),
            'taken'      => $count('INT'),
            'assist'     => $count('INT'),
            'blocked'    => $count('INT'),
            'spots'      => $count('SMALLINT'),
            'shots'      => $count('SMALLINT'),
            'hits'       => $count('SMALLINT'),
            'pens'       => $count('SMALLINT'),
            'medals'     => ['type' => 'TEXT'],
            'score'      => $count('INT'),
            'support'    => $count('INT'),
        ]);
        $this->forge->addPrimaryKey('id');
        $this->forge->addUniqueKey(['player_id', 'battle_id']);
        $this->forge->addKey(['player_id', 'ended_at']);
        $this->forge->addKey('battle_id', false, false, 'battles_battle_id');
        $this->forge->addForeignKey('player_id', 'players', 'id', 'CASCADE', 'CASCADE');
        $this->forge->createTable('battles');
    }
}
