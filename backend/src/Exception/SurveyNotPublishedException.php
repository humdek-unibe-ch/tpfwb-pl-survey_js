<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Exception;

/** Nobody can answer the survey: it has no published version. */
final class SurveyNotPublishedException extends \DomainException
{
    public function __construct(string $surveyId)
    {
        parent::__construct(sprintf('Survey "%s" has no published version.', $surveyId));
    }
}
