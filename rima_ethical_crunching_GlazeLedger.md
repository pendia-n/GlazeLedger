# Ethical Review: GlazeLedger

## Executive Judgement

GlazeLedger is ethically acceptable for an MVP if it remains a recordkeeping and publishing tool for ceramic process notes rather than a chemical safety advisor, food-safety certification system, or marketplace that pressures users to disclose private recipes. The core use case is constructive: artists and studios can reduce material waste, preserve learning from failed tests, teach more transparently, and make repeatable creative work less dependent on fragile memory. The product does not require sensitive personal data, location tracking, health data, biometric data, financial custody, or algorithmic ranking of people. Its primary data is user-created craft process information.

The main ethical risk is overconfidence. Ceramic glaze materials can include ingredients that require careful handling, ventilation, labeling, or food-contact judgment. If the app implies that a glaze is safe for dinnerware, child use, or studio handling, it could cause harm. The MVP avoids this by not calculating chemical safety, not providing toxicity recommendations, and not certifying recipes. The UI should consistently frame records as user-maintained process documentation.

Another risk is unintended disclosure. Ceramic artists may treat glaze recipes as trade secrets or studio intellectual property. Public result cards must be opt-in, conservative by default, and clear about what fields become public. The app should never make recipes public merely because a label or result card is generated.

Overall, GlazeLedger has low manipulation risk, low addiction risk, low fairness risk, and moderate-but-manageable safety/disclosure risk. It should pass with mitigations implemented.

ETHICAL_SCORE: 88

ETHICAL_DECISION: PASS

## Risk Table

| Risk | Severity | Likelihood | Notes |
|---|---:|---:|---|
| Users interpret records as food-safety or toxicity certification | High | Medium | Ceramic glazes can involve material and use-safety questions; MVP must avoid certification language. |
| Private glaze recipes accidentally exposed through public cards | Medium | Medium | Creative trade secrets require opt-in sharing and clear field previews. |
| Poor input validation creates misleading or unusable records | Medium | Medium | Bad records could waste materials or confuse students. |
| Studio power imbalance: teachers require students to publish work publicly | Medium | Low | Public sharing should be optional and private records should work fully. |
| Dark-pattern credit purchases or hidden limits | Medium | Low | Export credits must be transparent and non-coercive. |
| Data loss harms long-running studio records | Medium | Low | Records become valuable over time; backups and export matter. |
| Public cards used to harass or shame another artist's mistakes | Low | Low | Moderation and reporting can address abusive public content. |

## Harm Analysis

The product's intended benefits are concrete: fewer repeated failed firings, better teaching records, less material waste, and more durable studio knowledge. These are positive outcomes for individual artists and small institutions. The app does not automate decisions about people, allocate scarce resources, or infer sensitive attributes.

Potential harm arises from domain context. Glaze recipes involve materials that may be hazardous in powdered form or unsuitable for food surfaces without proper testing. If GlazeLedger presented itself as a safety evaluator, it would create false trust. The safe MVP design must repeatedly separate "recorded result" from "safe result." Fields such as "defect tags" and "notes" are fine; fields such as "food safe: yes" should be avoided unless backed by formal lab testing workflow, which is non-MVP.

## Privacy and Data Misuse

The app stores usernames, password hashes, sessions, ceramic records, and optional public card fields. This is relatively low-sensitivity data compared with health, finance, or location data. Still, recipe data may be economically valuable to an artist. Privacy defaults should be private. Public cards should use random non-enumerable IDs. The system should not expose user email addresses because the override requires username/password auth and no email is necessary for MVP login.

Data export should be supported because creative records may become long-lived and users should not be trapped. Deletion should remove private records and unpublish public cards. Logs should avoid storing full recipe payloads unless needed for debugging; structured logs should capture event names and IDs, not secret recipe details.

## Manipulation and Dark Patterns

Credit-based exports can become manipulative if labels are blocked after users invest time entering records. The MVP should clearly display free credits, price, and what actions consume credits. Core private CRUD should not be locked behind credits. Paid credits should apply to export/label convenience, not access to the user's own records.

The purchase placeholder must not simulate a successful live payment or imply that users have been charged. Any future Stripe or PayPal checkout should use explicit confirmation, clear pricing, and no hidden recurring billing.

## Exploitation and Addiction

The product is unlikely to create addictive behavior. It is task-based and tied to real studio workflows. There is a mild risk of social comparison if public glaze cards become a vanity mechanic. Avoid follower counts, popularity rankings, streaks, or competitive leaderboards in the MVP. Visual sharing is useful, but it should not pressure artists into revealing process details.

## Fairness and Bias

GlazeLedger does not use AI ranking or automated access decisions, so algorithmic bias is low. Fairness concerns relate to access and language. The initial English-only MVP may exclude non-English ceramic communities; that is acceptable for a first release if the product does not claim universal coverage. Pricing should keep a generous free tier for students and low-income hobbyists.

## Concrete Risks

1. False safety confidence about glaze toxicity or food-contact use.
2. Accidental disclosure of private recipes through public sharing.
3. Loss of valuable creative records due to weak export/backup practices.
4. Credit dark patterns that make users pay to retrieve their own records.
5. Public sharing used to copy another artist's distinctive recipe without consent.
6. Inaccurate user-entered units causing waste or failed firings.
7. Logs or support workflows exposing private studio process notes.

## Mitigations

1. Add clear disclaimers: GlazeLedger records user observations and does not certify food safety, toxicity, durability, or regulatory compliance.
2. Keep records private by default; require explicit opt-in before publishing each public card.
3. Show an exact public-card preview before publication.
4. Use non-enumerable public IDs and allow instant unpublish.
5. Keep private CRUD free within plan limits; do not require credits to view or export a basic CSV of user-owned data.
6. Validate units, percentages, cone values, dates, rating ranges, and text lengths.
7. Use structured logs that omit full recipe content.
8. Provide account deletion and data export.
9. Avoid leaderboards, popularity ranking, and social pressure mechanics.
10. Add rate limiting to registration and login to reduce abuse.

## Red-Line Conditions

The product becomes unethical if it:
- Claims a glaze is food-safe, non-toxic, or legally compliant without lab evidence and qualified review.
- Publishes private recipes by default.
- Prevents users from accessing or exporting their own records after they stop paying.
- Uses entered recipes to train or publish a shared recipe database without explicit consent.
- Adds manipulative recurring billing or hides credit consumption.
- Encourages unsafe material handling or kiln operation.

## Safer MVP Design Recommendation

The safest MVP is a private-first recordkeeping app with optional public result cards that exclude full recipe details unless a user deliberately includes them. Keep the product language grounded: "record," "label," "result," "observation," and "share card," not "certify," "approve," or "safe." Include a short disclaimer on recipe, result, label, and public card pages. Prioritize CSV export and unpublish controls. Do not add AI recommendations, food-contact claims, marketplace features, or image uploads in the first release.

## Final Ethical Decision

GlazeLedger passes because it helps users preserve craft knowledge, reduce waste, and teach repeatable process while collecting minimal personal data. The unresolved risks are manageable through private defaults, disclaimers, input validation, transparent credits, and avoiding safety claims.
