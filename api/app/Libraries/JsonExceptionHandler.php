<?php

namespace App\Libraries;

use CodeIgniter\Debug\ExceptionHandler;
use CodeIgniter\Debug\ExceptionHandlerInterface;
use CodeIgniter\HTTP\IncomingRequest;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;
use Config\Exceptions;
use Throwable;

/**
 * Whatever goes wrong, the API answers JSON in its own shape: `{"error": "..."}`, with what happened beside it only
 * on a developer's machine. Errors on the command line (`php spark`) are shown the framework's way.
 */
class JsonExceptionHandler implements ExceptionHandlerInterface
{
    private const KNOWN = [404 => 'not found', 405 => 'method not allowed'];

    public function __construct(private readonly Exceptions $config)
    {
    }

    public function handle(
        Throwable $exception,
        RequestInterface $request,
        ResponseInterface $response,
        int $statusCode,
        int $exitCode,
    ): void {
        if (! $request instanceof IncomingRequest) {
            (new ExceptionHandler($this->config))->handle($exception, $request, $response, $statusCode, $exitCode);

            return;
        }

        // A refusal the framework makes itself (a bad request) stays one; anything else is the server's fault
        $refused = $statusCode >= 400 && $statusCode < 500;
        $data    = ['error' => self::KNOWN[$statusCode] ?? ($refused ? 'bad request' : 'server error')];

        if (ENVIRONMENT === 'development') {
            $data['detail'] = sprintf(
                '%s: %s (%s:%d)',
                $exception::class,
                $exception->getMessage(),
                $exception->getFile(),
                $exception->getLine(),
            );
        }

        $response->setStatusCode($refused ? $statusCode : 500)->setJSON($data)->send();

        if (ENVIRONMENT !== 'testing') {
            exit($exitCode);
        }
    }
}
