<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

/**
 * Accounts. A player may register (a name and a password) on the record they already have, and sign in to it from
 * other browsers, so a player now has several tokens, one per browser: they move from `players` to `sessions`.
 */
class AddAccounts extends Migration
{
    public function up(): void
    {
        $this->forge->addField([
            'id'         => ['type' => 'BIGINT', 'unsigned' => true, 'auto_increment' => true],
            'player_id'  => ['type' => 'CHAR', 'constraint' => 32],
            // SHA-256 of the token one browser keeps
            'token_hash' => ['type' => 'CHAR', 'constraint' => 64],
            // Unix time, s
            'created_at' => ['type' => 'INT', 'unsigned' => true],
        ]);
        $this->forge->addPrimaryKey('id');
        $this->forge->addUniqueKey('token_hash');
        $this->forge->addKey('player_id');
        $this->forge->addForeignKey('player_id', 'players', 'id', 'CASCADE', 'CASCADE');
        $this->forge->createTable('sessions');

        $this->db->query(
            "INSERT INTO {$this->db->prefixTable('sessions')} (player_id, token_hash, created_at) "
            . "SELECT id, token_hash, created_at FROM {$this->db->prefixTable('players')}",
        );
        $this->withoutRewrites(fn () => $this->forge->dropColumn('players', 'token_hash'));

        $this->forge->addColumn('players', [
            // As the player typed it, and in lower case: names differ in more than case
            'name'          => ['type' => 'VARCHAR', 'constraint' => 20, 'null' => true],
            'name_key'      => ['type' => 'VARCHAR', 'constraint' => 20, 'null' => true],
            // Lower case; optional, kept for restoring a forgotten password later
            'email'         => ['type' => 'VARCHAR', 'constraint' => 254, 'null' => true],
            'password_hash' => ['type' => 'VARCHAR', 'constraint' => 255, 'null' => true],
            // Unix time, s. Null: a guest
            'registered_at' => ['type' => 'INT', 'unsigned' => true, 'null' => true],
        ]);
        $this->forge->addUniqueKey('name_key', 'players_name_key');
        $this->forge->addUniqueKey('email', 'players_email');
        $this->forge->processIndexes('players');
    }

    public function down(): void
    {
        $this->forge->dropKey('players', 'players_name_key', false);
        $this->forge->dropKey('players', 'players_email', false);
        $this->withoutRewrites(
            fn () => $this->forge->dropColumn('players', ['name', 'name_key', 'email', 'password_hash', 'registered_at']),
        );

        // One token per player again: the oldest of each
        $this->forge->addColumn('players', ['token_hash' => ['type' => 'CHAR', 'constraint' => 64, 'default' => '']]);
        $players  = $this->db->prefixTable('players');
        $sessions = $this->db->prefixTable('sessions');
        $this->db->query(
            "UPDATE {$players} SET token_hash = COALESCE((SELECT s.token_hash FROM {$sessions} s WHERE s.player_id = {$players}.id "
            . 'ORDER BY s.id LIMIT 1), \'\')',
        );
        $this->forge->dropTable('sessions');
    }

    /**
     * SQLite drops a column by building the table anew under a temporary name, and by default it points the foreign
     * keys of other tables (`battles`, `sessions`) at that name, which is then dropped. The legacy way leaves them on
     * `players`.
     */
    private function withoutRewrites(callable $change): void
    {
        $sqlite = $this->db->DBDriver === 'SQLite3';
        if ($sqlite) {
            $this->db->query('PRAGMA legacy_alter_table = ON');
        }
        $change();
        if ($sqlite) {
            $this->db->query('PRAGMA legacy_alter_table = OFF');
        }
    }
}
