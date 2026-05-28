<?php
declare(strict_types=1);

/**
 * DELETE /api/admin/sessions/track/{id}
 *
 * Super-admin only. Removes a tracked_sessions row by its ID.
 */

use CIQ\Db;
use CIQ\Jwt;

$token = ltrim((string)($_SERVER['HTTP_AUTHORIZATION'] ?? ''), 'Bearer ');
if ($token === '') $token = $_COOKIE['ciq_admin_jwt'] ?? '';
try {
    $caller = Jwt::verify($token, Jwt::AUD_ADMIN);
} catch (\Throwable) {
    ciq_error('unauthorized', 'Not signed in.', 401);
}
if (($caller['role'] ?? '') !== 'super_admin') {
    ciq_error('forbidden', 'Super admin only.', 403);
}

$trackId = (int)($_GET['track_id'] ?? 0);
if ($trackId <= 0) {
    ciq_error('bad_request', 'track_id is required', 400);
}

$pdo = Db::pdo();
$pdo->prepare(
    "DELETE FROM tracked_sessions WHERE id = :id AND tracked_by_admin_id = :me"
)->execute([':id' => $trackId, ':me' => $caller['sub']]);

ciq_json(['ok' => true]);
