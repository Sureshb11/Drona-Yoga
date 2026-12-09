# Business Rules

These rules are implemented once, in `packages/core`, and enforced on the server. Clients may
display entitlement state, but the server always recomputes it from the database.

Items marked **[OPEN]** have a proposed default that needs your confirmation (see DECISIONS.md).

## 1. Roles

| Capability                                                | Super Admin |  Instructor  |   Student    |
| --------------------------------------------------------- | :---------: | :----------: | :----------: |
| Manage users, instructors, system settings                |      ✓      |              |              |
| Configure plans, add-ons, prices, entitlements            |      ✓      |              |              |
| Payment reports, refunds bookkeeping                      |      ✓      |              |              |
| Create/archive batches, assign instructors                |      ✓      |              |              |
| Manage students in **assigned** batches                   |      ✓      |      ✓       |              |
| Schedule / reschedule / cancel classes (assigned batches) |      ✓      |      ✓       |              |
| Start and moderate classrooms                             |      ✓      | ✓ (assigned) |              |
| Mark / correct attendance                                 |      ✓      | ✓ (assigned) |              |
| Post announcements, upload materials                      |      ✓      | ✓ (assigned) |              |
| Batch group chat                                          |      ✓      | ✓ (assigned) | ✓ (enrolled) |
| Subscribe, buy add-ons, view own payments                 |             |              |      ✓       |
| Join live classes                                         | ✓ (observe) |      ✓       | ✓ (entitled) |
| View own attendance and materials                         |             |              |      ✓       |

- One user has one role. A person who is both instructor and student uses two accounts. This keeps authorization simple. **[OPEN — D-09]**
- Instructors are invited by a super admin (name and email). The account is created at once as an active instructor and the person gets an email with a link to choose their first password. The link is valid for 7 days and works once; until it is used the account can't sign in. An admin can resend the invite while no password is set, which replaces the link. An email that already has an account can't be invited: change that account's role instead. Students self-register and must verify their email.
- Super Admin accounts are created only by a seed or CLI command, never through public sign-up.

## 2. Plans and subscriptions

Built in Phase 5 (`packages/core/src/billing`). Payment design: DECISIONS D-43 to D-45.

- **Base plan** = an admin-configured membership: code, name, description, duration in **calendar months** (Monthly 1, Quarterly 3, Half-Yearly 6, Annual 12, or any 1 to 36), price in paise (GST-inclusive, D-18), on-sale flag, highlight, sort order and **entitlement keys** (always including `live.base`).
- **Add-on** = an admin-configured extra with one entitlement and a **monthly price**: Interactive Classroom, Premium Classroom, Recorded Class Access, Additional Coaching.
- **Entitlement keys** are fixed in code (so they can be checked) and attached by admins:
  - `live.base` (base plans)
  - `classroom.interactive`
  - `classroom.premium` (also implies `classroom.interactive`)
  - `recordings.access`
  - `coaching.additional`
- **Prices come only from the server.** A checkout request names a plan and/or add-ons, never an amount; the server prices it, creates the Razorpay order for that amount and checks the paid amount against it. Price changes apply to new purchases only: each paid period keeps the unit price it was sold at, and every change is audit logged with its before and after values. Plans and add-ons are taken off sale, never deleted.
- A **base plan is required** before buying an add-on alone. Premium and Interactive can't be held together (Premium includes Interactive).
- **Billing model (D-05, implemented as the default):** prepaid fixed terms. The student pays once per term through a Razorpay Order. Renewal is a new purchase. Renewing early **stacks** the new term on the end of the last paid plan. Terms are calendar months in UTC (31 Jan + 1 month = 28/29 Feb).
- **Add-on terms (D-06, implemented as the default):**
  - Bought with a plan: monthly price × the plan's months, for the same period as the plan.
  - Bought alone: pro-rated for the days left on the current plan (30 days to a month), rounded up to a whole rupee, minimum ₹99. It ends with the plan.
  - An add-on whose plan ends early (refund) ends with it.
- **Access starts only after a verified payment** (D-44): the signature checks out and Razorpay itself reports the payment captured for the exact order, amount and currency. A Checkout success shown in the browser is never enough.
- Item status: `pending_payment → active → (grace) → expired`, plus `cancelled` and `refunded`. A daily cron moves items to grace or expired. The **grace period** is 0 days by default (an admin setting arrives in Phase 7).
- Payment status: `pending → captured / failed / cancelled → refunded` (D-45). A payment that is captured after it failed or was cancelled still activates.
- Refunds are made in the Razorpay dashboard and recorded from the webhook. A **full** refund revokes the access it paid for (an add-on refund leaves the plan alone; a plan refund ends its add-ons). A **partial** refund is flagged for an admin to review and changes nothing. Self-service refunds are out of scope for v1.
- An add-on paid after its plan has already ended is not activated; it is flagged **refund due** for an admin.
- Receipts are numbered `RCPT-YYYY-NNNNN` from a database sequence and list the access periods the payment bought. They are receipts, not GST invoices (D-18).
- Admins can **extend** a base plan by days (its add-ons that end with it and the renewals stacked after it move too) and **grant** a complimentary plan with add-ons. Both require a reason and are audit logged.
- The mobile app shows membership, expiry and receipts, and sells plans and add-ons through Razorpay Checkout with the same server prices and verification as the web (D-10, D-49). A build can leave purchase out (`EXPO_PUBLIC_IN_APP_CHECKOUT=off`) if a store requires it.

## 3. Batches, enrollment, scheduling

- A **batch** has a name, description, level, one **primary instructor** (plus optional assistant instructors), timezone, capacity, a default classroom mode, status (`draft`, `active`, `archived`), and a recurring schedule.
- A student can be in many batches. An instructor can run many batches.
- Enrollment **[OPEN — D-08]**. Built in Phase 3: an admin or one of the batch's instructors enrolls and removes students, up to the batch capacity; a batch that is archived or full refuses new students. Still proposed: students request to join an `active` batch with open seats (auto-approved when capacity allows). An enrollment is separate from a subscription. Losing the subscription blocks class and group access but keeps the enrollment, so renewing restores access (D-38).
- Only an admin creates batches, changes its name, capacity, status and other settings, and assigns instructors. The batch's instructors may edit its description and group posting mode, add or end schedule rules, and see its attendance and history.
- Archiving a batch cancels its future sessions and makes its group read-only. Capacity can never drop below the number of active students.
- **Recurring schedule**: one or more rules (days of week, start time, duration, valid from/until) in the batch timezone. Adding a rule creates its sessions for the next 28 days; a daily cron job keeps the window rolling; ending a rule cancels its later sessions. Rescheduling, cancelling or adding individual sessions is still to come (with the classroom in Phase 5).
- Each class session has a **mode**: `regular`, `interactive` or `premium`. It defaults to the batch mode and can be overridden per session.
- Every batch automatically gets one **group channel** for chat and announcements.

## 4. Classroom engine and modes

There is one engine. The mode plus the participant's role produce a **permission set**, which the
server turns into LiveKit token grants and the client turns into UI.

| Permission                                      |   Regular    |                  Interactive                  |                    Premium                    |
| ----------------------------------------------- | :----------: | :-------------------------------------------: | :-------------------------------------------: |
| Instructor publishes camera/mic                 |      ✓       |                       ✓                       |                       ✓                       |
| Student subscribes to instructor                |      ✓       |                       ✓                       |                       ✓                       |
| Student publishes camera                        |      ✗       |                ✓ (self toggle)                |                ✓ (self toggle)                |
| Student publishes mic                           |      ✗       | ✓ (self toggle; host can mute or block, D-42) | ✓ (self toggle; host can mute or block, D-42) |
| In-class text chat (LiveKit data)               |      ✓       |                       ✓                       |                       ✓                       |
| Raise hand (server-set attribute)               |      ✓       |                       ✓                       |                       ✓                       |
| Gallery / speaker layouts                       | speaker only |                       ✓                       |                       ✓                       |
| Host: mute / remove / lower hands / lock room   |      ✓       |                       ✓                       |                       ✓                       |
| Host: spotlight a student for everyone          |      –       |                       ✓                       |                       ✓                       |
| Host: mute everyone, allow student screen share |      –       |                       –                       |                       ✓                       |
| Screen share                                    |  instructor  |                  instructor                   |        instructor + permitted students        |
| Video quality cap (simulcast top layer)         |     720p     |                     720p                      |                     1080p                     |
| Recording (LiveKit Egress → private storage)    |      –       |                       –                       |         ✓ when enabled and authorized         |
| Recording playback                              |      –       |                       –                       |       students with `recordings.access`       |

- Required entitlement to join: `regular` needs base only, `interactive` needs `classroom.interactive`, `premium` needs `classroom.premium` (which implies Interactive). Entitlements come from current plan and add-on items in the database (`entitlementsFor`); an add-on without a current base plan grants nothing.
- Student lacking the add-on for an interactive class **[OPEN — D-04; default implemented]**: they join with **regular (watch-only) permissions** and see an upgrade prompt. For a **premium** class without the add-on, they are **blocked** (`403 ADDON_REQUIRED`) and see the upgrade prompt.
- Join checks, in order: signed in; (students) active base subscription (`403 SUBSCRIPTION_REQUIRED`, checked before anything about the class); member of the batch (`404`, or `403 NOT_ENROLLED` for a former student); mode and add-on; then class status (`422` with `details.reason`: `TOO_EARLY`, `NOT_STARTED`, `ENDED`, `CANCELLED`, `LOCKED`; `403 REMOVED`).
- Join window: students from 15 minutes before the start until the scheduled end, once a host has started the class. Hosts (the batch's instructors and admins) start it in the same window, can reopen it before the scheduled end, and end it for everyone. A class still live 30 minutes after its end is closed by a cron job.
- Host decisions last for the whole class: a removed student can't rejoin until readmitted; a blocked camera or microphone stays blocked after a rejoin; Premium screen share is granted per student.
- Recording (Premium only, needs recording storage): a host starts and stops it; everyone sees the recording indicator. Each student is asked in the lobby whether the class may record them (D-41). Recording starts only when every student in the room has agreed; students without consent watch hidden and never publish while it runs.
- Attendance comes from LiveKit participant webhooks (D-40). A student is `present` if connected for at least 50% of the scheduled duration, `partial` if less, `absent` if never; recorded when the class ends for every enrolled student. Instructors and admins can correct a record after the class (reason required, audit logged); later recalculations keep the correction.
- Defaults that become admin settings later (Phase 7): join window 15 minutes, attendance threshold 50%, participant cap = batch capacity + 10, recording allowed when storage is configured. Video caps: 720p, Premium 1080p.

## 5. Communication

- **Batch group** (built in Phase 3): persistent chat between the batch's active students, its instructors and admins. It supports text, replies, photos and documents (private storage, 4 MB per file), unread counts and message times shown in the viewer's time zone. Emoji reactions and editing are still to come.
- **Access**: only members can see a group. A student also needs an active base subscription; without one the group stays listed but locked (D-38). Posting also needs an active batch, a posting mode that allows it (the batch's instructors can limit posting to instructors), and no active mute.
- **Moderation**: authors delete their own messages. The batch's instructors and admins delete others' messages (only an admin may delete an admin's message) and mute students for a set time; only an admin mutes an instructor. Deleted messages stay as "deleted" placeholders, and moderation is audit logged.
- **Announcements**: instructor or admin only. Pinned in the group and sent as in-app notifications. Email and push delivery come with notifications (Phase 6).
- **In-class chat**: lives only for the session (LiveKit data channel). It can optionally be saved to the class history.
- Direct messages between students: not in v1.

## 6. Learning materials

- Attached to a batch, and optionally to a specific class session. The types are file (PDF, image, video, audio) and external link.
- Visible to enrolled students with an active base subscription. Recordings additionally need `recordings.access`.
- Stored in a private bucket. Access uses short-lived signed URLs issued after an authz check.

## 7. Notifications

- Channels: in-app (always), email (per-category preferences), and push (mobile phase).
- Events: email verification, password reset, payment success or failure, subscription expiring or expired, enrollment, class scheduled, rescheduled or cancelled, class starting soon, announcement, new material.
