<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

/**
 * A registered player's name in the game, apart from the one they sign in with. The sign-in name is also the address
 * of their page (`/player/<name>`) and never changes; the name in the game is what others see (in a battle, on the
 * page) and may be changed now and then (`Config\Game::$displayNameEvery`). Both are unique, compared in lower case,
 * and neither may be another player's other one. An account made before this has its sign-in name for both.
 */
class AddDisplayName extends Migration
{
    public function up(): void
    {
        $this->forge->addColumn('players', [
            'display_name'       => ['type' => 'VARCHAR', 'constraint' => 20, 'null' => true],
            'display_key'        => ['type' => 'VARCHAR', 'constraint' => 20, 'null' => true],
            // Unix time, s, of the last change. Null: never changed since registering
            'display_changed_at' => ['type' => 'INT', 'unsigned' => true, 'null' => true],
        ]);
        $this->forge->addUniqueKey('display_key', 'players_display_key');
        $this->forge->processIndexes('players');

        $this->db->table('players')->where('name IS NOT NULL')
            ->set('display_name', 'name', false)->set('display_key', 'name_key', false)->update();
    }

    public function down(): void
    {
        $this->forge->dropKey('players', 'players_display_key', false);
        // SQLite rebuilds the table to drop a column and, unless told not to, repoints the tables that refer to it
        $sqlite = $this->db->DBDriver === 'SQLite3';
        if ($sqlite) {
            $this->db->query('PRAGMA legacy_alter_table = ON');
        }
        $this->forge->dropColumn('players', ['display_name', 'display_key', 'display_changed_at']);
        if ($sqlite) {
            $this->db->query('PRAGMA legacy_alter_table = OFF');
        }
    }
}
