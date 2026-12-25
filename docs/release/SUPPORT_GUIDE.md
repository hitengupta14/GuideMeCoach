# Support guide

For whoever answers support@guidemecoach.com. Most answers need only the admin pages at `/admin`, which work on a phone. Every admin action is recorded in Admin → Audit logs.

Before acting on an account, check that the email you are writing from matches the account's email. Never ask for a password, card number or one-time code.

## Accounts

**"I can't sign in."**
1. Admin → Users → search the email.
2. If the email is not verified, ask them to use "Resend verification" on the sign-in page, or use **Verify Email** on their user page once you are sure the address is theirs.
3. If they forgot the password: "Forgot password?" on the sign-in page emails a link that lasts one hour.
4. A blocked account cannot sign in. The admin pages have no unblock button; ask the owner, who can see why it was blocked in the audit log.

**"Delete my account."** They can do it themselves: Settings → Delete account, on the website or in the phone app. If they can't, an admin can delete from their user page. Deleting removes their profile, health answers, plans, workouts, messages and uploads, and cannot be undone. Payment records stay, without their name or email.

**"Send me my data."** Website → Settings → Download my data.

**"Stop emailing me."** Every news email has an unsubscribe link, and Settings → News emails turns them off. Account and payment emails still arrive.

## Premium

Premium is a prepaid pass for a month or a year. It never renews and never charges again.

**"I paid but don't have Premium."**
1. Admin → Billing: find the payment by their email.
2. If it is there and captured, Premium should be active. Ask them to sign out and in again. The daily reconciliation job also picks up missed payments within a day.
3. If the payment is not there, ask for the Razorpay payment id (it starts `pay_`) from their receipt email or bank, and check Razorpay's dashboard.
4. If they paid and the app cannot show it, grant the matching pass from their user page (**Grant 1 Month** or **Grant 1 Year**), and note the payment id in your reply.

**"I want a refund."** Within 7 days of paying, refund in full: Admin → Billing → the payment → **Refund**. The refund goes through Razorpay, and the access that payment gave ends. After 7 days, it is the owner's call.

**"Can I buy Premium on my iPhone?"** No. The iPhone app does not sell Premium. They can buy it on the website or the Android app, and it works on the iPhone once they sign in with the same account. (In replies, this is fine to say. The app itself must not say it; App Review does not allow it.)

**"My card was charged in dollars."** People outside India pay in US dollars; the price is shown before paying. If they are in India and were shown dollars, ask which country their connection was in. Their bank may add a foreign exchange fee.

**"It says the payment failed, but money left my account."** Failed payments are not captured; the bank releases the hold, usually within 5 to 7 working days. Check Admin → Billing for a matching captured payment first.

## AI coach and plans

**"The coach told me something unsafe" or "It ignored my injury."**
1. Ask for the date and a screenshot of the answer. Do not ask for more health detail than needed.
2. The admin pages do not keep what people ask the coach (Admin → AI Monitoring shows counts only), so the screenshot is the record. Send it to the owner; it may need a safety rule change.
3. Remind them the coach gives general guidance only, and anything that hurts should be assessed by a professional.

**"I've run out of AI requests."** AI features are Premium only; Pricing lists each allowance. They reset on the first of each month. Admins cannot add requests one by one.

## Phone app

**"Where are wearables?"** Wearable connections are not available yet. Nothing they logged is lost.

**"The app crashed."** Ask for the phone model, the app version (from the phone's own app settings or the store page) and what they did. Errors reach Sentry automatically; search there by the time.

## Escalate to the owner

- Disputes or chargebacks (Razorpay emails these).
- Any message about a medical emergency: reply that they should contact local emergency services, and tell the owner.
- Requests from lawyers, police or regulators.
- Anything you would need to change in the database by hand.
