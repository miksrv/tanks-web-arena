<?php

namespace App\Filters;

use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;

/** A filter that looks at a request only before its controller, and may refuse it. */
abstract class BeforeFilter implements FilterInterface
{
    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }

    /** The refusal: `{"error": …}`, with its status. */
    protected function refuse(int $status, string $error): ResponseInterface
    {
        return service('response')->setStatusCode($status)->setJSON(['error' => $error]);
    }
}
