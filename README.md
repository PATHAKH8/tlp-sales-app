# TL Pathak Sales App (Google Sheets + Apps Script)

- `index.html` – the app (host it on GitHub Pages).
- `config.json` – holds the web app URL so the whole team is connected.
- The backend (`Code.gs`) is not kept in this public repo. The owner keeps it privately and pastes it into the Google Sheet's Apps Script.

## Set up once (about 10 minutes)

### A. Backend (Google)
1. Create a new Google Sheet named **TL Pathak App Data**, using the Google account that owns the master catalog sheet.
2. Extensions → Apps Script. Delete what is there, paste all of the sales app `Code.gs` (owner's private copy), Save.
3. Choose the function `setup` and press Run. Allow the permissions (Advanced → Go to project, if Google warns that the app is unverified).
4. Deploy → New deployment → type **Web app** → Execute as **Me** → Who has access **Anyone** → Deploy. Copy the URL ending in `/exec`.

### B. App (GitHub)
5. Put the URL in `config.json`: `{ "apiUrl": "https://script.google.com/macros/s/.../exec" }`
6. Create a GitHub repo, upload `index.html`, `config.json` and this README. Settings → Pages → Deploy from branch → main / root.

### C. First use
7. Open the app and **register yourself first**. The first account becomes the administrator.
8. Change the master catalog sheet's sharing to **Restricted**. The app now reads it through the script.
9. Team members register in the app. Approve them in the app's admin screen, or tick `approved` in the **Users** tab.
   Tick `can_view_cost` only for people who may see purchase rates.

## Day to day
- Dealers, company logo and the sheet list are saved to the Google Sheet and shared with everyone straight away.
- Forgotten password: in the Google Sheet, menu **TL Pathak App → Reset a user password**.
- Remove a user: untick `approved` or delete the row in the Users tab.
- If you ever change `Code.gs`: Deploy → Manage deployments → Edit → Version: New version → Deploy (the URL stays the same).

## How purchase rates are protected
The script removes any catalog column whose header contains: cost, purchase, standard_price, buy price,
buying, dealer price, landed. Change `COST_HEADER` at the top of `Code.gs` if your headers differ.
Admins and users with `can_view_cost` receive those columns.

## Website app (`website/`)
Admin-only tile on the app home. It makes a product website for one machine type from the shared catalogue,
scores every page for Google, and publishes it as a static site to its own GitHub repository (or as a ZIP).
- `website/index.html` – the builder. `website/gen.js` – makes the pages, SEO tags, sitemap and enquiry cart. `website/publish.js` – photos, ZIP and GitHub publishing.
- The GitHub key is typed by the admin on the Publish tab and stays in that browser only. It is never stored in this repo.
- Prices and buying rates are filtered out of every published page.

## Old CRM clients and old products
- **Clients.** The old CRM's client list (about 2,30,000 clients after merging duplicates) is kept in private Google Sheets.
  It is never loaded into the app. The quotation's "Find an existing client" box and the Clients tab send what was typed to
  the backend, which searches and sends back only the matching clients. Any approved login can search; nobody can download the list.
- **Old products.** The old CRM's product list is read from a private Google Sheet through the login. It is searched inside the
  quotation ("Or find it in the old CRM") and browsed in the **Old Products** tab.
- **Pictures.** `crm-images/` holds the old CRM's product pictures. The product sheet's "Image" column names the file.
- The backend side is a separate file, `ClientDB.gs`, kept privately with `Code.gs`. It needs two lines in `route_()`:
  `case 'clientdb_search': return clientDbSearch_(req);` and `case 'oldcrm_products': return oldCrmProducts_(req);`
- Until the backend has that file, the app says the old list is "not switched on yet" and everything else works as before.

## Despatch Planner (`despatch/`)
Tile on the app home, shown or hidden per person under Settings > Users & access. It checks whether machines fit a truck
by weight, deck, width, height and balance, in 3D. `despatch/three.min.js` is the 3D library (three.js r128, MIT). `despatch/models.js` draws the trucks and machines.
- `despatch/team.js` is the shared team list. Jobs, trucks and machines are saved in the Google Sheet through the login; freight is sent only to people the admin ticks.
- The backend side is a separate file, `Despatch.gs`, kept privately with `Code.gs`. It needs one line in `route_()`: `case 'despatch': return despatch_(req);`
- Until the backend has that file, everything stays in that browser only, as before.
- Truck and machine figures are typical ones. Nothing in it is client data or a buying rate.

## Purchase (`purchase/`)
Tile on the app home, shown or hidden per person under Settings > Users & access. Requirement, RFQ, quote comparison, PO with approval,
progress, payments record, receiving check and supplier list.
- The backend side is a separate file, `Purchase.gs`, kept privately with `Code.gs`. It needs one line in `route_()`: `case 'purchase': return purchase_(req);`
- A PO can start directly (New PO), from a client quote (`purchase/#fq/<quote id>`, linked from the quotations list), from the product list, or from an RFQ.
- The script decides who sees suppliers, buying rates and client price, and only the admin can approve. The page never receives what a person may not see.
- Until the backend has that file, the app says it is "not switched on yet".
- `purchase/jspdf.umd.min.js` makes the PO PDF (jsPDF 4.2.1, MIT). No client, supplier or rate data is in this repo.

## Card Scan (`cards/`)
Tile on the app home, shown or hidden per person under Settings > Users & access, for logins that have the Leads part.
Photo of a visiting card > details read and checked > saved as a lead in the same Leads list the Sales app uses > WhatsApp thank-you from the salesperson's own phone >
call and second-message reminders > "Make quote" opens the quotation in the Sales app with the client and machines filled in.
- The backend side is a separate file, `Cards.gs`, kept privately with `Code.gs`. It needs one line in `route_()`: `case 'cards': return cards_(req);`
- Cards are read by Google AI (Gemini) when the script has a `GEMINI_API_KEY` script property, otherwise by Google's own text reader. The key never comes to this page.
- The script decides who sees a card: the admin, people with "see all quotes", the person who scanned it and the person it was given to.
- Photos taken without network wait on that phone (IndexedDB) and are sent when the network is back. `cards/sw.js` keeps only the app's own files for offline opening.
- Until the backend has that file, the app says it is "not switched on yet". No client data is in this repo.
