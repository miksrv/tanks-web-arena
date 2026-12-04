<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

class CreateBattles extends Migration
{
    public function up(): void
    {
        $count = static fn (string $type): array => ['type' => $type, 'unsigned' => true, 'default' => 0];

        $this->forge->addField([
            'id'         => ['type' => 'BIGINT', 'unsigned' => true, 'auto_increment' => true],
            // The battle as its source names it: several players of one network battle share it
            'battle_id'  => ['type' => 'VARCHAR', 'constraint' => 40],
            'player_id'  => ['type' => 'CHAR', 'constraint' => 32],
            // Who counted it: `local` (the player's browser) or `server` (the ranked server)
            'source'     => ['type' => 'VARCHAR', 'constraint' => 8],
            'vehicle'    => ['type' => 'VARCHAR', 'constraint' => 32],
            'mode'       => ['type' => 'VARCHAR', 'constraint' => 16],
            // Unix time, s. No `ended_at`: opened in a browser and not reported yet
            'started_at' => ['type' => 'INT', 'unsigned' => true],
            'ended_at'   => ['type' => 'INT', 'unsigned' => true, 'null' => true],
            // 1 win, 0 draw, -1 loss
            'result'     => ['type' => 'TINYINT', 'default' => -1],
            'outcome'    => ['type' => 'VARCHAR', 'constraint' => 16, 'default' => ''],
            'survived'   => ['type' => 'TINYINT', 'constraint' => 1, 'unsigned' => true, 'default' => 0],
            'kills'      => $count('SMALLINT'),
            'damage'     => $count('INT'),
            'taken'      => $count('INT'),
            'assist'     => $count('INT'),
            'blocked'    => $count('INT'),
            'spots'      => $count('SMALLINT'),
            'shots'      => $count('SMALLINT'),
            'hits'       => $count('SMALLINT'),
            'pens'       => $count('SMALLINT'),
            // Medal names, a JSON list
            'medals'     => ['type' => 'TEXT'],
        ]);
        $this->forge->addPrimaryKey('id');
        $this->forge->addUniqueKey(['player_id', 'battle_id']);
        $this->forge->addKey(['player_id', 'ended_at']);
        $this->forge->addForeignKey('player_id', 'players', 'id', 'CASCADE', 'CASCADE');
        $this->forge->createTable('battles');
    }

    public function down(): void
    {
        $this->forge->dropTable('battles');
    }
}
