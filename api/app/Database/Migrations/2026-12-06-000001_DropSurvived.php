<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

/**
 * «Выжил» (Survived) is gone from the statistics: with returns in every mode, never being knocked out in a battle
 * says little. The column goes too.
 */
class DropSurvived extends Migration
{
    public function up(): void
    {
        $this->forge->dropColumn('battles', 'survived');
    }

    public function down(): void
    {
        $this->forge->addColumn('battles', [
            'survived' => ['type' => 'TINYINT', 'constraint' => 1, 'unsigned' => true, 'default' => 0],
        ]);
    }
}
