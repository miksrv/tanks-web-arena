<?php

namespace Config;

use App\Libraries\Identity;
use CodeIgniter\Config\BaseService;

/**
 * The application's own services, beside the framework's.
 */
class Services extends BaseService
{
    /** Who the request is from (set by the `player` filter). */
    public static function identity(bool $getShared = true): Identity
    {
        return $getShared ? static::getSharedInstance('identity') : new Identity();
    }
}
