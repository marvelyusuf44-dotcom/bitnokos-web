# BitNokos Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` can only be read by its owner (`request.auth.uid == userId`) or a verified admin.
2. Customers cannot self-assign `role: "admin"`, `status: "suspended"`, or modify `balance`/`bonusBalance` directly.
3. Deposit creation from client must have `status: "pending"`, `credited: false`, `verifiedByWebhook: false`, and `userId == request.auth.uid`.
4. Terminal deposits (`completed`, `expired`, `cancelled`) and closed tickets (`closed`) cannot be mutated by customers.
5. Ticket replies under `/tickets/{ticketId}/replies/{replyId}` validate ownership/admin against the parent `/tickets/{ticketId}` document (`get()`).
6. All `allow list` queries strictly evaluate `resource.data.userId == request.auth.uid` (or `referrerUserId`) or `isAdmin()`.
7. All document IDs match `^[a-zA-Z0-9_\-]+$` with max length 128.
8. Every write mandates `request.auth.token.email_verified == true` and server timestamp `request.time`.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Self-assign admin role on register: `POST /users/u1` with `{ role: "admin" }`.
2. Direct balance forgery: `PATCH /users/u1` with `{ balance: 9999999 }`.
3. Shadow field injection: `POST /users/u1` with `{ isVerified: true }`.
4. Unverified admin email spoof: `email: "marvelyusuf44@gmail.com"`, `email_verified: false`.
5. PII cross-user read: user `u2` reading `/users/u1`.
6. Unscoped list scraping: user `u2` listing `/deposits` without `where("userId", "==", "u2")`.
7. Fake completed deposit creation: `POST /deposits/d1` with `{ status: "completed", credited: true }`.
8. Mutating terminal deposit: user `u1` updating `/deposits/d1` when existing status is `completed`.
9. Cross-user ticket reply injection: user `u2` writing to `/tickets/t1/replies/r1` where ticket `t1` belongs to `u1`.
10. ID poisoning: creating `/tickets/<1500-char-junk>`.
11. Client timestamp spoofing: creating `/tickets/t1` with `createdAt: Timestamp(1999)`.
12. Non-admin settings overwrite: customer writing `/settings/platform`.
