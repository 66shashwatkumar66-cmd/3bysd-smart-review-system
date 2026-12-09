# 3DBYSD Smart Reviews — App UI and Workflow Guide

## What the app does

3DBYSD Smart Reviews manages reusable QR and NFC review stands for businesses. An administrator creates or assigns a stand, adds the business's Google review link and presentation details, and gives the stand to a business account. A customer scans the stand, optionally creates an AI-assisted review draft, and continues to the business's Google review page.

The app has two main experiences:

- **Customer experience:** a mobile-first review page opened from a QR code or NFC tag.
- **Management experience:** a protected workspace for cards, business settings, scan activity, printing, NFC setup, users, and administrators.

This guide describes the current interface and how its visible controls work. It intentionally contains no application source code or code samples.

## Visual theme

- The interface uses a light, calm background with white panels, soft gray borders, rounded corners, and subtle shadows.
- Google-inspired blue is the main action color. Green communicates active or successful states; amber marks stock, warnings, and pending items; red marks errors or disabled items; purple is used for administrative access and role controls.
- The management header and selected control panels use deep navy backgrounds for contrast. A thin four-color Google stripe appears in the main admin header and sign-in surfaces.
- Plus Jakarta Sans is the main typeface. Card identifiers, URLs, dates, and other technical values use a monospaced typeface.
- Icons, compact badges, status labels, clear empty states, inline notices, and loading indicators help users understand what is happening.
- Layouts adapt to screen size. Admin tables and forms become narrower or stacked on phones; customer screens are designed around a single phone-width column.

## Navigation and access

### Public customer links

A stand has a permanent customer link such as `/r/0001`. The app also recognizes the customer-entry route aliases `/c/`, `/review/`, and `/nfc/`. Customers do not need to enter the management workspace or sign in.

### Management navigation

The admin workspace has a sticky header with the 3DBYSD brand, a card count, account controls, and a menu button. On wide screens, the main modules appear in the header; the slide-out menu provides the full module list on all screen sizes. The menu closes after a selection, can be dismissed with Escape or the backdrop, and shows the active account and role.

The available management modules are:

- Cards Inventory
- QR Scan Logs
- Review Page Customizer
- Print Sheets
- NFC URL Generator
- Mobile Simulator
- Advertisements, Users & Logins, and Master Admin Control for the Master Admin

The signed-in user's access determines which cards and modules are available. Restricted sub-admins see their assigned cards and the card tools their permissions allow. The Master Admin can temporarily switch the workspace into a sub-admin's view; a visible warning banner and exit control identify that mode.

## Customer review experience

### Initial and unavailable states

Before showing the review form, the page loads the stand's business settings. It can show:

- A loading screen while the stand is looked up.
- An invalid-link message when the stand identifier is malformed.
- A connection error with a retry action when the service cannot be reached.
- A not-found message when the stand does not exist.
- A disabled-stand message when an administrator has deactivated it.
- An upcoming or expired subscription message when the stand is outside its active dates.

These states offer a path back to the admin dashboard when opened from an admin preview; otherwise, they provide a home or retry action where appropriate.

### Business header and rating

The customer page starts with a compact sticky header. It identifies the Google Review Assistant or direct Google Reviews mode and provides a link to skip directly to Google when a safe destination link is configured.

A business card shows the uploaded logo, or a branded initial when there is no logo, followed by the custom headline or business name, category, and a short instruction. An unassigned stand opened as a preview is marked as a live interactive preview and can link back to its admin configuration.

The first review step is a one-to-five-star rating selector. Each rating has a short sentiment label, from a strong positive experience to below expectations.

### AI-assisted review flow

When AI Assistant Mode is on, the customer can:

1. Select relevant experience highlights. A business can configure its own tags; otherwise, the page shows general highlights such as friendly staff, fast service, value, and cleanliness.
2. Add an optional personal note, such as a product, dish, or staff member they want to mention.
3. Choose English or Hinglish and select a tone: casual, warm, professional, enthusiastic, or direct.
4. Generate a review. The page shows a progress state, then an editable draft and its word count.
5. Try another version, edit the draft, copy it, and open the Google review form.

Language and tone are required before generation. Once they are selected, changing the language or tone can regenerate the draft; changing the rating or selected highlights also refreshes it after a short pause. The customer can always choose to skip AI and write directly on Google.

On an error, the page shows a review-generation notice and a manual **Try Again** action. It does not silently submit a draft.

### Direct Google mode

When AI Assistant Mode is off, the page keeps the star rating and replaces the draft workflow with a direct **Write Review on Google** action. If no Google review link is configured, it explains that the destination is missing.

### Sponsored content and business links

Active advertisements can appear in four placements: below business information, between review sections, below the draft or review action, and near the footer. Each ad can show its sponsor, headline, description, image, and call-to-action. Ads are visually marked as sponsored and do not replace the review controls.

If WhatsApp or Instagram details are configured, a **Let's Connect** button opens a small panel with the available business links. The button is hidden when neither link exists.

The page footer identifies the business and whether the stand uses the AI assistant or direct Google mode.

## Sign-in and account states

### Session check

When the management app starts, it first verifies the Firebase sign-in session. A compact loading card explains that authentication and Firestore are being checked.

### Google sign-in page

The sign-in page introduces the protected admin portal and offers Google sign-in. It also provides sample public stand previews for testing. If a browser blocks the sign-in popup, the page can offer a full-page redirect flow. Authentication errors include a link to Firebase and domain diagnostics.

### Access pending

A Google-authenticated person who is neither an authorized administrator nor assigned any stands sees an access-pending page. It explains that the account needs authorization or card allocation and provides a sign-out action.

## Shared admin workspace

The admin workspace has a centered content area, a sticky navigation header, inline success/error notices, and a footer describing the platform. A dark quick-test banner offers public stand links and a phone preview. The dashboard also shows the account's card totals and scan activity.

### Dashboard summary

Three summary panels show:

- Total QR scans and average scans per active card.
- Assigned, available, and disabled stand counts.
- The three assigned business profiles with the most scans.

The scan summary opens the logs. A business entry can open its customer preview.

## Cards Inventory

This is the main workspace for managing stands. The heading and card count reflect the current user's scope. The page includes shortcuts to scan logs, the review customizer, NFC tools, CSV export where permitted, and batch creation for the Master Admin.

The inventory can be searched by card ID, business, category, notes, or Google review URL. Flexible card-ID search accepts common forms such as a padded ID, a number without leading zeroes, or a customer link. Filters cover assigned, available, and disabled stand states, as well as subscription status.

The responsive card list/table displays stand identity, business details, AI state, assignment and subscription information, and available actions. Depending on the user's permission and the stand, actions can include:

- Assign or edit business details.
- Open or copy the permanent customer link.
- Preview the customer page.
- Download a QR image or vector file.
- Open NFC tools or review customizer shortcuts.
- View the stand's scan history.
- Toggle AI Assistant Mode when allowed.
- Select multiple cards and change their status together.
- Delete a card as the Master Admin.

An empty inventory explains that a sub-admin needs stands assigned by the Master Admin.

### Add Cards dialog

The batch dialog creates a series of permanent stand IDs. It offers common quantity buttons and a custom count, start number, zero-padding length, and optional prefix. A live preview shows the first and last IDs and the resulting permanent-link format before the administrator confirms creation.

### Assign or edit card dialog

The card form connects a stand to a business. It includes business name and category, the direct Google review URL, internal stand notes, card status, subscription start and end dates, custom experience keywords, and optional WhatsApp and Instagram details.

The Master Admin can also assign the stand to a registered Google account or enter an account email. AI Assistant Mode can be enabled or disabled when the account has permission. The form validates the review URL, contact details, and subscription dates, and includes help for finding the correct Google review link.

### Card confirmation and NFC tools

Destructive card actions use a confirmation dialog. A separate NFC tools dialog provides the permanent stand URL and guidance for copying or programming it onto a physical tag.

## QR Scan Logs

The logs page has summary metrics for historical scans, stands with scans, timestamped scan events, and the current data scope. A refresh action reloads the event data; CSV export follows the selected view and filters.

Two views are available:

- **Historical Card Totals:** cumulative counts stored on each card. Users can filter to stands with scans, search, open a stand's event log, or preview its customer page.
- **Timestamped Scan Events:** individual events with time, card, business, source, outcome, subscription state, and path information.

Search works across stand and business information. The event view can filter by card, QR/NFC/direct source, outcome, and date range. Filters can be cleared, and both views paginate long results.

## Review Page Customizer

This page changes how a selected stand looks and behaves for customers. A selector chooses the stand; an optional **Apply to all cards** control broadens changes. The page can open the public stand in another tab and has a live phone preview that updates as settings change.

The settings include:

- Business logo upload, replace, and remove controls. Supported image formats and size guidance are shown beside the preview.
- AI Assistant Mode on/off, subject to the user's permission.
- Industry keyword presets for cafés and bakeries, restaurants, salons and spas, clinics, retail, hotels, automotive repair, and professional services.
- A custom list of experience tags that customers can select.
- Review tone, custom headline, and optional AI prompt guidance.
- WhatsApp and Instagram contact details. The customer-facing connection button appears only when at least one link is set.

**Save Keyword Changes** saves the configuration. **Reset Default** restores the default tags and tone-related settings.

## Print Sheets

The print page prepares stand cards for physical printing. Filters show all cards, available stock, or assigned cards. The page creates a printable sheet with each stand's ID, business name or stand label, category, QR code, NFC/scan instruction, star artwork, and permanent route.

Users can choose standard or compact layout, print the sheet, or download individual QR artwork as PNG or SVG. Print controls and download actions are kept out of the printed sheet.

## NFC URL Generator

The NFC generator creates or updates a stand using a business name and a direct Google review link. Optional inputs include category and a hardware or placement note.

The Master Admin can use available stock or create the next sequential card. A restricted sub-admin can work only with cards already authorized for their account. The form also includes AI Assistant Mode when permitted.

After generation, the page shows the permanent customer URL and offers:

- Copy the NFC URL.
- Test it in the customer preview.
- Write the URL to a tag through Web NFC when the browser and device support it.
- Download a companion QR image.

A short guide explains how to write the URL with a phone app when Web NFC is unavailable.

## Mobile Simulator

The simulator opens as a modal with a phone-shaped frame around the real customer review page. A card selector switches between accessible stands, and an external-link control opens the chosen customer link in a new tab. It is intended for testing the full customer experience before printing or handing out a stand.

## Master Admin Control

This module is available to the Master Admin. It combines administrator management, role simulation, and the Firestore operations panel.

### Administrator list and role simulation

The page identifies the current role and displays Master Admin and restricted sub-admin accounts as cards. Each card shows the account identity, authorized card scope, and permission badges. The role selector switches the workspace into the selected sub-admin's view; a banner elsewhere in the workspace identifies that mode and provides an exit action.

The registration/edit dialog collects a name and email, role, assigned cards, and operational permissions. The Master Admin can search and select cards and control whether a sub-admin can edit assigned card details, toggle AI, or export CSV. Batch creation and card deletion remain Master Admin capabilities.

Deleting an administrator requires confirmation. The confirmation explains that the administrator's access is revoked while existing card assignments, business settings, and scan records remain.

An optional access-request panel can show pending, approved, and rejected sub-admin requests when request data and actions are connected to the workspace.

### Firestore operations panel

The database panel shows connection health, latency, cloud card count, local workspace card count, and security status. Its actions can check database health, synchronize cards, download a JSON snapshot, and reveal a summary of the main stored collections. It also shows project/database identifiers and explains that Firestore is the authoritative store.

## Users & Logins

This Master Admin module lists accounts that have authenticated with Google. Summary cards show total accounts, verified accounts, Master Admins, and the active session.

The list can be searched by email, name, or user ID and filtered by role. Administrators can refresh the list, export a JSON snapshot, and use **Verify & Add User** to authorize an account. Each user can be assigned a Master Admin, Sub-Admin, or Viewer role. The table shows identity, verification/revocation state, role, login count, last login, and available actions.

Removing a user requires confirmation. The primary Master Admin account is protected from removal and role changes.

## Advertisements

Advertisement management is restricted to the Master Admin. Summary cards show total ads, active ads, impressions, clicks, and average click-through rate.

The page searches by campaign name, advertiser, headline, or destination link. Filters narrow the list by placement and effective status: active, paused, scheduled, or expired. Ad cards show the creative, placement/schedule, impression and click totals, and click-through rate. Administrators can pause or activate a campaign, preview it, edit it, or delete it after confirmation.

The create/edit dialog includes campaign name, advertiser, headline, description, destination URL, call-to-action text, optional image, placement, status, priority, and date schedule. A live ad preview helps check the presentation before saving.

Customer-facing ad placements are below business information, between review sections, below the draft/action area, or in the footer. A disabled placement hides an ad.

## Sign-in and diagnostics dialogs

- **Google Authentication:** provides the official sign-in flow and reports authentication problems. When opened by an administrator in user-authorizing mode, it can collect an email, display name, and viewer or sub-admin role without replacing the current admin session.
- **Firebase & OAuth Diagnostics:** checks the current domain, authentication session, persistence mode, Firestore connection, and OAuth configuration. When a custom domain is not authorized, it explains where to add it and can copy the hostname. It can rerun checks.
- **General feedback:** workspace actions show inline success, information, or error banners rather than relying on browser alerts.

## Common workflow

1. The Master Admin creates a batch of stand IDs or assigns an existing stand.
2. The administrator enters the business's Google review URL and business information, assigns the stand to an account if needed, and configures subscription and AI settings.
3. The business customizes the customer page, tags, tone, logo, and contact links, then checks the live preview.
4. The stand's QR code is printed or its permanent URL is written to an NFC tag.
5. A customer scans or taps the stand, chooses a rating and review options, optionally generates and edits a draft, and continues to Google.
6. Administrators review scan totals and timestamped events in QR Scan Logs.

## Responsive and interaction notes

- The customer review flow is intentionally phone-first, with a centered narrow content column and large touch targets.
- The admin workspace uses wider multi-column panels on desktop and stacks them on smaller screens.
- Tables that need more width remain scrollable or switch to stacked cards on mobile.
- Dialogs use a dimmed backdrop, clear titles, and explicit cancel/close actions. Several dialogs also support keyboard dismissal and focus handling.
- Loading, success, error, empty, disabled, and restricted states are shown in the interface instead of leaving users without feedback.
