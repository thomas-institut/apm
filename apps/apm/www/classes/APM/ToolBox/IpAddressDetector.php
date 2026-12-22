<?php

namespace APM\ToolBox;

use Psr\Http\Message\ServerRequestInterface;

class IpAddressDetector
{

    public function __construct(private readonly ?ServerRequestInterface $request = null)
    {
    }

    public function getIpAddress(): ?string
    {
        $forwardedIp = $this->getParam('HTTP_X_FORWARDED_FOR');

        if ($forwardedIp !== null) {
            return explode(',', $forwardedIp)[0];
        }
        return $this->getParam('REMOTE_ADDR');
    }

    private function getParam(string $param): ?string
    {
        if ($this->request === null) {
            return $_SERVER[$param] ?? null;
        }
        return $this->request->getQueryParams()[$param] ?? $_SERVER[$param] ?? null;
    }

}