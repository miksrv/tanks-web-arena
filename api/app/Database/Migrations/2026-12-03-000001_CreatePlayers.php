<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

class CreatePlayers extends Migration
{
    public function up(): void
    {
        $this->forge->addField([
            'id'         => ['type' => 'CHAR', 'constraint' => 32],
            // SHA-256 of the token the player's browser keeps
            'token_hash' => ['type' => 'CHAR', 'constraint' => 64],
            // Unix time, s
            'created_at' => ['type' => 'INT', 'unsigned' => true],
        ]);
        $this->forge->addPrimaryKey('id');
        $this->forge->createTable('players');
    }

    public function down(): void
    {
        $this->forge->dropTable('players');
    }
}
