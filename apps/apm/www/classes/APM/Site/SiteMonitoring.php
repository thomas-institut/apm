<?php


namespace APM\Site;

use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface as Request;
use ThomasInstitut\Profiler\SystemProfiler;

class SiteMonitoring extends SiteController
{

    /**
     * @param Request $request
     * @param ResponseInterface $response
     * @return ResponseInterface
     */
    public function ping(Request $request, ResponseInterface $response): ResponseInterface
    {
        SystemProfiler::setName("Site:" . __FUNCTION__);
        $response->getBody()->write("APM is alive");
        return $response;
    }

}