# Sign-up API

Receives the sign-up form of the website, saves it in Postgres and sends the confirmation email.
Hono on Node 24, which runs the TypeScript directly: there is no build step.

- `_includes/formulier.html`, `assets/js/signup.js`: the form. Its texts are in `_data/signup.yml`.
- `src/schema.ts`: all tables of the database, with Drizzle. Start here to see what is stored.
- `src/registrations.ts`: what the form may send, and saving it.
- `src/email.ts`: the emails in four languages.
- `src/mailer.ts`: sends it, and tries again later if that fails.
- `src/payments.ts`: paying with Mollie: the link to pay, and what Mollie reports back.
- `src/participants.ts`: keeps the organiser's Google Sheet up to date, and reads the public list from it.
- `src/albums.ts`: the list of photo albums in Lychee, for the photo page. It has nothing to do with the sign-ups; it is
  here because browsers may not read that list from Lychee themselves.
- `migrations/`: made from `schema.ts`, and run by themselves at startup. Do not edit them by hand.

The website calls the API directly, at the address in `_config.yml`. Only the websites in `src/app.ts` may do that
from the browser.

## Put it online with Dokploy

`compose.yml` holds the API and its Postgres database.

1. Create a Compose service from this repository: type Docker Compose, branch `master`, compose path
   `./api/compose.yml`. Set the watch path to `api/**`, so that a change to the website does not
   redeploy the API. A push to `api/` then updates it by itself; the database keeps running and its
   data is in `/srv/db/hpr_api` on the server.
2. Fill in the variables from `.env.example` under Environment. With a missing or wrong one the
   API does not start, and the log says which.
3. Add the domain `api.horsepowerrun.nl` to the service `api` with container port 3000 and HTTPS,
   and point its DNS record to the VPS. For another domain, change `api` in `_config.yml` and set `API_URL` as well.
4. Check that the first dump is in `/srv/dumps/hpr_api`. `signup-db-backup` makes one at every start and
   every hour, and Backrest takes them off the server.
5. Check https://api.horsepowerrun.nl/api/health. It should show your own internet address: the limit of 10 sign-ups
   an hour per visitor depends on it.

### Connect the Google Sheet

1. In https://console.cloud.google.com, make a project and turn on the **Google Sheets API** for it.
2. Under IAM & Admin > Service Accounts, create a service account. It needs no roles.
3. Open it, and under Keys add a key of the type JSON. A file is downloaded. It is a password: keep it out of this repository.
4. Make an empty Google Sheet and share it with the email address of the service account, as Editor.
   Share it with nobody else than the organisers: it holds addresses and phone numbers.
5. In Dokploy, set `GOOGLE_SHEET_ID` and `GOOGLE_SERVICE_ACCOUNT` (see `.env.example`) and deploy.

The API makes the tab `Deelnemers` with the first sign-up. Sign-ups from before are added too.

For a new edition, make a new sheet and change `GOOGLE_SHEET_ID`.

### Turn on online payment

1. In the Mollie dashboard, under Developers > API keys, copy the test key.
2. Set `MOLLIE_API_KEY` in Dokploy and deploy. The log says `Online payment: test`.
3. Sign up and choose to pay online: Mollie's test page lets you choose how the payment ends.
4. Before the real opening, delete the test sign-ups and change to the live key. Payments made with the
   test key cannot be read with the live one.

There is nothing to set up in Mollie for the webhook: every payment tells Mollie where to report. In case that does
not arrive, the API also asks Mollie every 10 minutes about payments that are not finished.

### Get a warning when something goes wrong

Set `WARN_EMAIL` to the address of who looks after the API. To see if it arrives, run `npm run test-warning` in
the terminal of the service `api` in Dokploy. It warns when an email fails 3 times, the sheet cannot be updated
for 5 minutes, or a payment or request fails; at most once every 6 hours per problem.

A warning cannot arrive when the mail server or the whole API is down. An uptime monitor on
https://api.horsepowerrun.nl/api/health sees the API being down.

### Restore a dump

Stop the API and restore into an empty database, before the API has made its tables in it:

    zcat /srv/dumps/hpr_api/last/signup-latest.sql.gz | docker exec -i <signup-db container> psql -U signup -d signup -v ON_ERROR_STOP=1

## Open sign-up

1. Check `EVENT_DATE` and the prices, set `SIGNUP_OPEN=true` and redeploy the API.
2. Publish `nl/inschrijven.md`, which already has the form (`{% include formulier.html %}`), and the pages about prices,
   participants and information. The translations follow.

Until then these pages can be seen and tried on https://hpr-preview.netlify.app. That is a second Netlify project
that builds the same `master`, with `SHOW_HIDDEN_PAGES=true` (`_plugins/hidden_pages.rb`). It shows the hidden pages
with "Tonen op de testsite" turned on in Tina. Its form uses the same API: a sign-up there is a real one.

`EVENT_DATE` is also the date on the pages (`{% include event-date.html %}`) and of the countdown on the homepage.
The website fills in dates and prices when it is built, and again in the browser. So after a change, also use
"Trigger deploy" in Netlify (both projects), for who has no JavaScript and for search engines.
`REFUND_BEFORE` is the date in the refund policy, in the form and on the pages (`{% include refund-policy.html %}`).
Its text is in `_data/refund.yml`. Refunds themselves are made by hand, in the Mollie dashboard or by bank transfer.
Which edition it is (the 44th) is typed in the pages.

`SIGNUP_OPEN=false` closes it: the page then says so instead of showing the form.
The old Google Form is still there as `{% include formulier_google.html %}`.

## Payments

Nobody pays at the event. Who lives in the Netherlands goes straight to iDEAL/Wero after signing up. Everyone else
chooses: online with Mollie, or a bank transfer within two weeks. A transfer gets the email with the bank details at
once, with a link to pay online after all. For a request (see below) there is nothing to pay yet.

iDEAL must be turned on in the Mollie dashboard, or people from the Netherlands cannot pay.

The confirmation email waits for the payment of who pays online. Paid: it is sent at once and says so,
without a link to pay. Not paid after 10 minutes: it is sent with the link, and says that the sign-up is
provisional. Paying after that sends a short email that it is complete. A bank transfer outside Mollie does not.

The email has a link (`/api/pay/...`) that keeps
working: it gives the open payment, or a new one if that was cancelled or expired. Nobody can pay twice.
Afterwards people land on `/nl/bedankt`, or on `/nl/betaling` if the payment did not finish.

With prices in pounds set (`COST_PER_..._GBP`), the English pages show them next to the euros, and people from the United Kingdom can choose to pay online in
pounds. Mollie takes those by card and PayPal, and converts them to euros. A bank transfer is always in euros.

The tab `Betalingen` in the sheet shows what came in through Mollie, also refunds made in the Mollie
dashboard. Only the API changes that tab. A bank transfer outside Mollie is not seen: the organiser ticks
`Overboeking ontvangen` in `Deelnemers`.

## The organiser's list

Every sign-up becomes one row in the tab `Deelnemers`. After that the API never changes the row, so it can be
corrected, sorted, coloured and copied freely.

- Columns may be moved, removed or added. Do not rename them: the API finds them by name.
- `Betaalt via` says what someone chose: `Online` or `Overboeking`.
- `Online betaling` shows the status from the tab `Betalingen`. Copies of the tab in the same file show it too.
- Do not change `Nummer`, and keep the names of the tab, `Nummer` and `Te beoordelen` as they are.
- Someone cancels: delete the row, which also takes them off the public list. It does not come back. To keep the row,
  add a column `Afgemeld` with checkboxes and tick it.
- A motorcycle from 1921 up to 1929 is a request; newer ones are refused. Its row is yellow, `Aanvraag`
  says `Ja`, and `Te beoordelen` is ticked, which keeps it off the public list.
  Accepted: untick it, and send the person the link in `Betaallink` with the payment information. Refused: delete
  the row. A list from before these columns existed gets them by typing their names in the first row.
- Someone who signed up by email can be added by hand, without a number.
- Changes show up on the website within a minute or two. They do not go back to the database.

The public list (`{% include table.html %}`, on the page Deelnemers) shows only name, country (as a flag), make,
model, year, engine capacity and power. The flag comes from `Land`: `NL`, `BE`, `DE`, `FR`, `DK` or `UK`. Another country has none.
Someone appears after paying online, or when `Overboeking ontvangen` is ticked. A row without a number, added by hand,
is always shown.

## Work on it

    npm install
    npm run check     # types
    npm test          # needs no database

### Change the database

Change `src/schema.ts`, then run `npm run migration -- --name what_changed` and commit the new files in
`migrations/` with it. Read the SQL first: a new required column needs a default if there are sign-ups already.

`npm run studio` shows the tables in the browser. Set `DATABASE_URL` to a database your computer can reach;
the live one is not open to the internet.

### Try the form

On the website, https://horsepowerrun.nl/testsignup opens the form with a button that fills it in. Sending it is a real
sign-up, and with the live Mollie key also a real payment. Delete the row afterwards to take it off the public list.

On your own computer: build the website with a page that includes the form, then run `node test/preview.ts`
(or `node test/preview.ts path/to/_site`). It keeps data in memory and prints emails instead of
sending them.
