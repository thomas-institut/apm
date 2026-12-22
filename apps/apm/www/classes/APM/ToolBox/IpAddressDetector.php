<?php

namespace APM\ToolBox;

use Psr\Http\Message\ServerRequestInterface;

readonly class IpAddressDetector
{

    public function __construct(private ?ServerRequestInterface $request = null)
    {
    }

    public function getIpAddress(): ?string
    {
        $forwardedIp = $this->getServerParam('HTTP_X_FORWARDED_FOR');

        if ($forwardedIp !== null) {
            return explode(',', $forwardedIp)[0];
        }

        return $this->getServerParam('REMOTE_ADDR');
    }

    private function getServerParam(string $param): ?string
    {
        if ($this->request === null) {
            return $_SERVER[$param] ?? null;
        }
        return $this->request->getServerParams()[$param] ?? $_SERVER[$param] ?? null;
    }

}