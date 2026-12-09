<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

/**
 * Battles fought offline and reported later (`POST v1/battles/offline`): the time up to which a player has already
 * reported them. Each moment can be claimed by one report only, so the battles a player says they fought offline
 * can never add up to more time than has passed. 0: nothing reported yet.
 */
class AddOfflineUntil extends Migration
{
    public function up(): void
    {
        $this->forge->addColumn('players', [
            'offline_until' => ['type' => 'INT', 'unsigned' => true, 'default' => 0],
        ]);
    }

    public function down(): void
    {
        $this->forge->dropColumn('players', 'offline_until');
    }
}
