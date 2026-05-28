<?php
declare(strict_types=1);

/**
 * POST /api/heartbeat
 *
 * No CSRF required (uses Authorization header, not cookie).
 * Accepts either an admin or client JWT.
 *
 * Updates last_seen_at for the session identified by the JWT's jti claim.
 * If the session was "offline" (last_seen_at > 90 s ago) this is treated as
 * a fresh "came online" event and any SA tracking this user gets notified.
 */

use CIQ\Db;
use CIQ\Jwt;

// Extract token from Authorization header or respective cookie.
$raw = trim((string)($_SERVER['HTTP_AUTHORIZATION'] ?? ''));
if (str_starts_with($raw, 'Bearer ')) {
    $token = substr($raw, 7);
} else {
    $token = $_COOKIE['ciq_admin_jwt'] ?? ($_COOKIE['ciq_jwt'] ?? '');
}

if ($token === '') {
    http_response_code(204);
    exit;
}

// Try admin audience first, then client.
$payload  = null;
$audience = null;
foreach ([Jwt::AUD_ADMIN, Jwt::AUD_CLIENT] as $aud) {
    try {
        $payload  = Jwt::verify($token, $aud);
        $audience = $aud;
        break;
    } catch (\Throwable) {}
}

if ($payload === null) {
    http_response_code(204); // silently ignore expired/invalid tokens
    exit;
}

$jti        = (string)($payload['jti'] ?? '');
$sessionKey = hash('sha256', $jti);
$now        = time();
$cutoff     = $now - 90;

$pdo = Db::pdo();

try {
    // Fetch current session to detect "came online" event.
    $sess = $pdo->prepare(
        "SELECT id, user_type, user_id, admin_id, last_seen_at
           FROM sessions
          WHERE session_key = :key
          LIMIT 1"
    );
    $sess->execute([':key' => $sessionKey]);
    $session = $sess->fetch();

    if (!$session) {
        http_response_code(204);
        exit;
    }

    $wasOffline = ($session['last_seen_at'] < $cutoff);

    // Update last_seen_at.
    $pdo->prepare("UPDATE sessions SET last_seen_at = :t WHERE session_key = :key")
        ->execute([':t' => $now, ':key' => $sessionKey]);

    // Notify tracking admins on fresh "came online".
    if ($wasOffline) {
        $userType = $session['user_type'];
        $trackedId = $userType === 'admin' ? (int)$session['admin_id'] : (int)$session['user_id'];

        // Resolve display name.
        $nameRow = null;
        if ($userType === 'admin') {
            $nr = $pdo->prepare("SELECT name, role FROM admins WHERE id = :id LIMIT 1");
            $nr->execute([':id' => $trackedId]);
            $nameRow = $nr->fetch();
        } else {
            $nr = $pdo->prepare("SELECT name FROM users WHERE id = :id LIMIT 1");
            $nr->execute([':id' => $trackedId]);
            $nameRow = $nr->fetch();
        }
        $displayName = $nameRow ? $nameRow['name'] : 'Unknown';
        $roleLabel   = $userType === 'admin' ? ucwords(str_replace('_', ' ', $nameRow['role'] ?? '')) : 'Client';

        // Find all admins tracking this user.
        $trackers = $pdo->prepare(
            "SELECT tracked_by_admin_id FROM tracked_sessions
              WHERE user_type = :ut AND tracked_user_id = :uid"
        );
        $trackers->execute([':ut' => $userType, ':uid' => $trackedId]);

        foreach ($trackers->fetchAll() as $tracker) {
            $notifId = bin2hex(random_bytes(8));
            $pdo->prepare(
                "INSERT INTO admin_notifications
                    (id, admin_id, kind, title, body, link_user_id, link_kind, created_at)
                 VALUES (:id, :aid, 'user_online', :title, :body, :luid, :lk, :ts)"
            )->execute([
                ':id'   => $notifId,
                ':aid'  => $tracker['tracked_by_admin_id'],
                ':title'=> "🟢 $displayName is online",
                ':body' => "$roleLabel just came online.",
                ':luid' => $userType === 'client' ? $trackedId : null,
                ':lk'   => $userType === 'client' ? 'user' : null,
                ':ts'   => gmdate('Y-m-d\TH:i:s\Z'),
            ]);
        }
    }
} catch (\Throwable) {
    // Heartbeats must never error out visibly.
}

http_response_code(204);
