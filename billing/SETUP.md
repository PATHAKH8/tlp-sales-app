# TL Pathak Billing — setup

Billing lives at `/billing/` on the same GitHub site as Sales, Stock and the app home. Its tile is on the app home, and it uses **the same login**.

Until step 1 is done:

- the admin can try Billing in **demo mode**, where bills are saved on that phone only;
- the team sees "Billing is being set up".

## 1. Server (one time, about 10 minutes)

1. Go to script.google.com and click **New project**. Name it *TL Pathak Billing*. Paste in the billing `Code.gs` (owner's private copy — it is not kept in this public repo) and click Save.
2. Open **Project Settings › Script properties** and add:
   - `APP_SHEET_ID` = `1k5CiScn8wOirHdnOFpRc0aTJSUG8Xvj9XtdIggbm-IU` (the "TL Pathak App Data" sheet)
   - `APP_TOKEN_SECRET` = copy the value of `TOKEN_SECRET` from the **Sales app's** Apps Script, under Project Settings › Script properties. This is what makes one login work in every app. It is the same value the Stock app uses.
3. Run `setup` once and allow the permissions. This creates the *TL Pathak Billing Data* sheet.
4. Go to **Deploy › New deployment › Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Copy the `/exec` URL.
5. On GitHub, open `billing/config.json` and change it to `{ "apiUrl": "PASTE-THE-EXEC-URL" }`. Commit. Billing is now live for everyone you allow.

## 2. Companies

The first time you open Billing, it copies every company from **Sales › Companies**. That includes the GSTIN, address, state, bank, account number, IFSC and quote prefix.

- Each company gets its own bill series, for example `PIK/26-27/0001`. Change these under **Billing › Settings › Numbering**.
- If you add a company in Sales later, tap **Pull companies from Sales app** under **Billing › Settings › Companies**.
- Add a logo (under 30 KB) or a link to the logo under **Settings › Companies**.

## 3. Who can use Billing

Access is set in two places:

1. **App home › Settings › Users & access › Billing column.** This decides who sees the tile.
2. **Billing › Settings › Users.** This decides what each person may do:
   - which companies they can bill from;
   - which bill types they can make;
   - whether they can make or update e-way bills;
   - whether they can cancel;
   - whether they can edit prices;
   - an approval limit.

New people start as **View only**. Admins can do everything.

## 4. GST portal (pay per bill)

1. Buy credits at **gstinapi.in**. Ask them to enable your GSTINs and to tell you which GSP name to pick on the portal.
2. For **each GSTIN**:
   1. Log in at einvoice1.gst.gov.in.
   2. Go to API Registration › User Credentials › Create API User.
   3. Choose **Through GSP**, pick their GSP and set a username and password.
   4. Do the same on ewaybillgst.gov.in, under Registration › For GSP.
3. In **Billing › Settings › GST portal**:
   1. Choose **gstinapi.in** and paste the API key.
   2. Enter the API username and password for each GSTIN, then tap **Save**. They are stored on the server only; the team never sees them.
4. Keep **Sandbox** ticked and make one test bill. When it looks right, untick Sandbox.

To change provider later, choose it in the same screen. For other providers, fill in the paths under **Advanced**. **Free — JSON upload** works with no provider: you upload the bill on the portal yourself and paste the IRN back into Billing.

## Notes

- The code on this site is public, like the other apps. Keys and passwords are never in the code; they stay in the Apps Script properties.
- Bills are saved in the *TL Pathak Billing Data* sheet, in the Invoices tab. Every action is written to the Log tab.
