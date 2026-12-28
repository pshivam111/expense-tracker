# Expense Tracker

Sort a month's bank, card and UPI statements into your own categories and see the totals.

## Desktop app
Needs [Node.js](https://nodejs.org). Once, run `npm install`. Then `npm start` opens the app, which saves to `data/classifications.json` by itself.

`npm run build` makes `dist/ExpenseTracker.exe` for Windows. Kept in `dist/`, the .exe saves to the project's `data` folder; moved elsewhere, to `Documents/Expense Tracker`.

## Use
Open `index.html` in a browser. The first time, choose your categories. Add statements, sort the stack, read the summary.

Statements are recognised automatically. So far: SBI account statement (Excel), HDFC account statement (text) and HDFC credit card statement (its `.csv` download). Others are added in `formats.js`. A file is imported only if its layout is recognised and its transactions add up to the totals printed in it.

- Excel and CSV only. PDF is not supported yet. Remove any password from the file first.
- In Chrome or Edge, click **Create classifications file** and save `classifications.json` in the `data` folder. It holds everything: categories, payee rules, approved totals and all entries, and git ignores it. After reopening the app you may need to click **Reconnect file**.
- Categories > Download backup keeps a full copy.
- Refunds of cancelled purchases are subtracted from the category you pick for them. Cashback and other money coming in are not.
- Never commit real statements to this repository.

Transfers to your own accounts are marked "Not an expense" on import, as are payments of a card whose statement you have added. You can change any of them under All entries.

## Every month
A month runs from the 21st to the 20th, matching the card billing cycle. On or after the 21st, add the statements, sort, then **Approve month** on the Summary tab. An approved month is locked and counts in the Year tab. Card purchases count in the month of their statement date. Bank entries count by date, so you can add two calendar-month statements and each entry lands in the right month.

## Investments
SIPs (`INVESTNOW` entries) are tagged Investment and shown separately, not as expenses. You can tag other entries as Investment too.

## Rules
On the Rules tab, say that names beginning with some text go to a category. The app also remembers how you sorted a payee.

## Test
    node tests/core.test.js

`vendor/` holds SheetJS 0.18.5 (Apache-2.0). That version has a known flaw with maliciously crafted files, so only open statements you downloaded from your bank.
