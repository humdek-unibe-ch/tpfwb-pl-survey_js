<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Tests\Http;

use App\Exception\ServiceException;
use App\Service\Core\ApiResponseFormatter;
use Humdek\SurveyJsBundle\Http\SurveyJsReplies;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\JsonResponse;

/**
 * Every error the plugin answers follows the host's rule: a code in `error`
 * that clients branch on, and the text a person reads in `message` (or the
 * catalogue key the host resolves into it).
 */
#[AllowMockObjectsWithoutExpectations]
final class SurveyJsRepliesTest extends TestCase
{
    public function testErrorCarriesCodeAndText(): void
    {
        $reply = $this->replies()->invalid(['The request body is not JSON.']);

        self::assertSame(400, $reply?->getStatusCode());
        $body = $this->body($reply);
        self::assertSame('body_not_json', $body['error']);
        self::assertSame('tpfwb-pl-survey_js.server.body_not_json', $body['message_key']);
    }

    public function testSchemaErrorsCarryTheirCodeAndList(): void
    {
        $body = $this->body($this->replies()->invalid(['answers: required']));

        self::assertSame('request_invalid', $body['error']);
        self::assertSame('tpfwb-pl-survey_js.server.request_invalid', $body['message_key']);
        self::assertSame(['answers: required'], $body['validation']);
    }

    public function testARefusalCarriesCodeTextAndReason(): void
    {
        $body = $this->body($this->replies()->failure('already_submitted_once', 'server.already_submitted_once', 409, 'already_submitted_once', messageParams: ['survey' => 'SV_1']));

        self::assertSame('already_submitted_once', $body['error']);
        self::assertSame('tpfwb-pl-survey_js.server.already_submitted_once', $body['message_key']);
        self::assertSame(['survey' => 'SV_1'], $body['message_params']);
        self::assertSame(['reason' => 'already_submitted_once'], $body['data']);
    }

    public function testARefusedServiceCallKeepsItsCodeAndText(): void
    {
        $refusal = ServiceException::keyed('too_many_uploads', 'tpfwb-pl-survey_js.server.too_many_uploads', 400, messageParams: ['max' => '50']);

        $reply = $this->replies()->refused($refusal, 422, 'file_invalid');

        self::assertSame(422, $reply->getStatusCode());
        $body = $this->body($reply);
        self::assertSame('too_many_uploads', $body['error']);
        self::assertNull($body['message']);
        self::assertSame('tpfwb-pl-survey_js.server.too_many_uploads', $body['message_key']);
        self::assertSame(['max' => '50'], $body['message_params']);
        self::assertSame(['reason' => 'file_invalid'], $body['data']);
    }

    public function testAHostRefusalPassesItsCatalogueKey(): void
    {
        $refusal = ServiceException::keyed('section_not_found', 'server.cms.section_not_found', 404, null, ['id' => 3]);

        $body = $this->body($this->replies()->refused($refusal, 404));

        self::assertSame('section_not_found', $body['error']);
        self::assertNull($body['message']);
        self::assertSame('server.cms.section_not_found', $body['message_key']);
        self::assertSame(['id' => 3], $body['message_params']);
    }

    public function testEveryCodeTheControllersAnswerIsACode(): void
    {
        $codes = [];
        foreach (glob(__DIR__ . '/../../src/Controller/Api/V1/*.php') ?: [] as $file) {
            preg_match_all("/->failure\\(\\s*'([^']*)'/", (string) file_get_contents($file), $matches);
            $codes = [...$codes, ...$matches[1]];
        }

        self::assertGreaterThanOrEqual(15, count($codes));
        foreach ($codes as $code) {
            self::assertMatchesRegularExpression(ServiceException::CODE_PATTERN, $code);
        }
    }

    /** @return array<string, mixed> */
    private function body(?JsonResponse $reply): array
    {
        self::assertNotNull($reply);
        $body = json_decode((string) $reply->getContent(), true);
        self::assertIsArray($body);

        return $body;
    }

    private function replies(): SurveyJsReplies
    {
        $formatter = $this->createMock(ApiResponseFormatter::class);
        $formatter->method('formatError')->willReturnCallback(
            static function (
                string $error,
                int $status = 400,
                mixed $data = null,
                ?array $validationErrors = null,
                array $meta = [],
                ?string $message = null,
                ?string $messageKey = null,
                array $messageParams = [],
            ): JsonResponse {
                ServiceException::assertCode($error);

                return new JsonResponse([
                    'error' => $error,
                    'message' => $message,
                    'message_key' => $messageKey,
                    'message_params' => $messageParams,
                    'data' => $data,
                    'validation' => $validationErrors,
                ], $status);
            },
        );

        return new SurveyJsReplies($formatter);
    }
}
