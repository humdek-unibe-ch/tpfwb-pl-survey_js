<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Exception;

/** Publishing or restoring a version was refused; `detail` is the part the text shows (names or problems). */
final class SurveyPublishRefusedException extends \DomainException
{
    public function __construct(string $message, int $code, public readonly string $detail)
    {
        parent::__construct($message, $code);
    }
}
