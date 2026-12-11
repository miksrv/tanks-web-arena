<?php

use CodeIgniter\Router\RouteCollection;

/**
 * The API, version 1. Requirements: docs/online.md; every call is described in api/README.md.
 *
 * @var RouteCollection $routes
 */
$routes->group('v1', static function (RouteCollection $routes): void {
    // A browser on another host asks first (the `cors` filter answers)
    $routes->options('(:any)', static fn () => '');

    // Anyone
    $routes->get('server', 'Server::show');
    $routes->post('players', 'Players::create', ['filter' => 'throttle:signUps']);
    $routes->get('players/(:segment)', 'Players::show/$1');
    // Sent with the browser's guest, if it has one: the guest's battles go to the account
    $routes->post('sessions', 'Sessions::create', ['filter' => 'throttle:signIns']);

    // A player (`Authorization: Bearer <id>.<token>`)
    $routes->group('', ['filter' => 'player'], static function (RouteCollection $routes): void {
        $routes->get('records', 'Records::index');
        // A battle takes minutes: nobody opens or reports them faster than a few a minute
        $routes->post('battles', 'Battles::open', ['filter' => 'throttle:reports']);
        $routes->post('battles/offline', 'Battles::offline', ['filter' => 'throttle:reports']);
        $routes->put('battles/(:segment)', 'Battles::report/$1', ['filter' => 'throttle:reports']);
        $routes->post('tickets', 'Tickets::create');
        $routes->get('account', 'Account::show');
        // Both answer whether a name, an email or a password is right: tried at the sign-ins' pace
        $routes->post('account', 'Account::create', ['filter' => 'throttle:signIns']);
        $routes->patch('account', 'Account::update', ['filter' => 'throttle:signIns']);
        $routes->delete('sessions', 'Sessions::delete');
    });

    // The ranked server: signed with the secret it shares with the API
    $routes->post('results', 'Results::create', ['filter' => 'signed']);
});
