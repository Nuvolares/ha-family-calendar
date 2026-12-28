# Changelog

## 0.29.1 — 2026-12-28

- Clock, dates and times always follow Home Assistant's time zone, not the one of the browser you are looking from. Events created or changed while away are stored with the house's time too.

## 0.29.0 — 2026-12-25

- New option `look: dusk`: solid charcoal and gold, to match the [Dusk dashboard](https://github.com/Nuvolares/ha-dusk-dashboard). Panels and events are solid, so nothing shines through the text. Dialogs match.
- New option `show_date: false`: no big date on top. Without date, clock and weather, the family and the view button share one row, and the calendar gets the space.
- The week view on phones has readable columns; swipe sideways for the other days.

## 0.28.2 – 2026-12-18

- **Cookidoo week planner:** a meal removed from the meal plan while the sync could not run (during a restart, or while Cookidoo was unreachable) is now also removed from Cookidoo's planner at the next check, instead of staying there.

## 0.28.1 – 2026-12-18

- **Add ingredients can be undone:** items the *Add ingredients* button puts on a shopping list come off again when you remove that meal or pick a different recipe for it (items that were already on the list just lose that recipe's note).
- **Meal dialog on phones:** the close button and the bottom buttons stay on screen while you scroll, and the dialog no longer slides sideways.

## 0.28.0 – 2026-12-18

- **Meal plan by day:** each day lists its meals (one or more), + adds another. That's the new default and matches Cookidoo's planner; Settings → Meals → *Plan* switches back to Breakfast, Lunch, Dinner, Snack. Meals you planned before still show.
- **Cookidoo week planner in step (optional):** Settings → Meals → *Keep the meal plan and Cookidoo's week planner in step*. Recipes planned here go to that day in Cookidoo, with their ingredients on Cookidoo's shopping list; recipes planned in the Cookidoo app show up here; removing a meal on either side removes it on the other and takes its ingredients off the shopping list (unless the recipe is planned on another day too). Checked every 5 minutes; changes made while Cookidoo is unreachable are sent later.
- **Meal picker on phones:** typing a meal is only on the first tab (*Type or recent*); Search has a big, full-width field, and picking a recipe from Search or Collections names the meal by itself.

## 0.27.2 – 2026-12-18

- **Item notes on lists:** the Lists page shows each item's note under it (e.g. "1/4 gal for Tomato soup" from a recipe), with recipe names you can tap to open the recipe. The Overview's list box shows the note on one line.

## 0.27.1 – 2026-12-18

- Meal picker: each Cookidoo collection is listed once (it showed some several times), and Search only shows recipes in your Cookidoo language.

## 0.27.0 – 2026-12-18

- **Pick meals from recipes:** tapping a meal now offers **Recent** (meals you planned lately, always there), and with the Cookidoo integration set up also your **Cookidoo collections** (a "Favorites" collection first) and **Search** of all Cookidoo recipes. Typing a meal works as before.
- **Add ingredients:** a meal picked from a recipe can put its ingredients on a shopping list, each noting how much is for that recipe ("1/4 gal for Tomato soup"). Items already on the list get the recipe added to their note.
- Optional all the way: without Cookidoo (or when it's down) nothing breaks, and Cookidoo is only read.

## 0.26.1 – 2026-12-09

- **Chores are added in one place:** the + button is gone from Chores → Today (that view is for checking off); add chores in the list, now simply called **Chores** (Today · Chores · Rewards).

## 0.26.0 – 2026-12-09

- **School breaks & vacations:** a new event can be a **School break** or **Vacation** (type pills at the top of New event): from–until, for the family or certain people, shown on the calendar with shaded days. Tap one to change or delete it.
- **Chores rest on breaks:** each chore has **On breaks**: *Always*, *Not on school breaks or vacations* (homework), *Not on vacations*, or *Only on school breaks* (summer chores). Resting chores disappear for those days (no missed chores, the sensors and parents' summary agree), and the Chores page shows the break with what's resting.
- **Breaks from a school calendar:** Settings → Calendars → a calendar → **Use its breaks for chores**: all-day events like "Winter Break", "Spring Break", "No School" or "Teacher Workday" count as school breaks (for the calendar's people, or everyone). Works even if the calendar isn't shown.
- **All chores:** a third view in Chores lists every chore once with everyone it's assigned to, grouped by Every day / Weekdays / Certain days / Monthly / Once, to find and edit any chore.
- **Shared chores, smarter edits:** a chore given to several people opens with all of them. Only removing people takes it away from them; removing people *and* changing something keeps the old chore for the removed people and makes the change a new chore for the others. Delete removes it for everyone.
- **Monthly chores:** repeat *Once a month* on a chosen day (29–31 fall on the last day of shorter months).

## 0.25.2 – 2026-12-09

- **Phones come with the Person:** when you pick a family member's *Person*, the phones signed in to the Home Assistant app with that person's account are ticked automatically (and listed first, marked *signed in as them*). After updating, family members who already have a Person but no phones get theirs once, so they can receive doodles, list reminders and chore summaries right away.
- **Fills the whole screen everywhere:** the Overview (and the card as a panel) now measures the space down to the bottom of the screen. Before, TVs and older tablets whose browser doesn't know the newer screen-height unit, or dashboards with a hidden header, could show an empty strip below the calendar.

## 0.25.1 – 2026-12-09

- **Week view in its earlier look, with times:** back to a rounded column per day with event cards (time, title and people), but each card now sits at its time, with the hours on the left and no grid lines. All-day events and holidays stay at the top of the day, and the current-time line runs across the week.

## 0.25.0 – 2026-12-09

- **Limits for kids:** in a kid's member settings (with *Kid* on) choose what they may see and do when the card is opened with their own Home Assistant account (their *Person*): which events they see (only their own, their own and family events, or everyone's), whether they may add, change and delete events (off by default), which pages are in their menu, the meal plan (hidden, view only or editable) and which lists they see. On to-do lists they only see the items linked to them, and in Chores only their own chores. Kids never see Settings and can't create, change or delete chores and rewards; doodling and the doodle carousel always work. The integration enforces these too (lists are written by Home Assistant directly, so for those it's the card only). Other accounts, like the wall tablet, are not affected.
- **Week view always has times:** the week is always the time grid with the hours on the left and every event at its time (the "list of cards per day" layout is gone).
- **Current time across the whole week:** a red line runs across all days at the current time, with the time on the left, and stronger in today's column (also in the Day view).

## 0.24.0 – 2026-12-08

- **Chore summary for parents:** mark the kids (Family → their settings → *Kid*), then pick in **Settings → Chores** which parents get the summary and how often (every 30 minutes, every hour or every 2 hours). The chores the kids tick off are collected and sent as one message per interval to the parents' phones: each kid with their chores and stars. Nothing is sent when nothing was done, and a chore that's un-ticked before the summary goes out is left out. Tapping it opens the Chores page (also when the app was closed). **Send test** sends it to one parent right away.

## 0.23.1 – 2026-12-08

- Fix: tapping a list reminder while the Home Assistant app was closed opened the app's start dashboard instead of the list (the app ignores the notification's link on a cold start). Now the integration remembers the reminder for 10 minutes, and when that person opens the app (on any dashboard) or brings it back to the front, it goes straight to the list, once.

## 0.23.0 – 2026-12-08

- **New Settings layout:** Settings opens on a short list of tiles (Family, Menu & home screen, Overview, Doorbell, Calendars, Lists, Doodle notifications, Parent lock), each with a one-line summary of how it's set. Tap one to see only that part; the arrow at the top goes back.
- **Test a list reminder for one person:** in a list's settings → Arrival reminder → *Test*, pick a family member and tap **Send test**: their phones get the list right away, as if they had arrived at a store.

## 0.22.0 – 2026-12-08

- **Arrival reminders for lists:** in a list's settings (… next to its name) tick one or more zones (e.g. every store you shop at) and the family members it's for. When one of them arrives at one of those places, their own phones (the *Phones* in their member settings) get the list's open items, with a sound (high priority on Android, time sensitive on iOS). Tapping the notification opens the dashboard right on that list. Items linked to other family members are left out. At most one reminder per person, list and place every 20 minutes. **Send now to test** sends it right away.
- A screen opened from a reminder doesn't jump back to the home screen for 30 minutes.

## 0.21.0 – 2026-12-08

- **Doorbell: Additional actions.** Settings → Overview → Doorbell → *Additional actions*: pick switches, lights, buttons, scripts, scenes or automations to switch on / press / run when the doorbell rings, e.g. each wall tablet's Fully Kiosk *Screen* switch so its screen wakes up. Home Assistant does this itself, once per ring, even when no dashboard is open.
- **Doorbell: ding-dong.** Every screen with the card plays a two-tone chime when the doorbell starts ringing (switch it off, or try it with *Test*, in the Doorbell settings). Browsers only allow sound after the screen was touched once; Fully Kiosk can also allow it with *Autoplay audio*.
- Fix: changing several screen settings quickly could undo an earlier change when the card reloaded before the save was stored.

## 0.20.2 – 2026-12-08

- **Own icon:** the integration ships its icon (`brand/icon.png`, `brand/icon@2x.png`), shown in Settings → Devices & services on Home Assistant 2026.3 and newer.

## 0.20.1 – 2026-12-08

- **Doorbell: the last picture right away.** While the live stream starts, the box shows the last picture of the camera's device (e.g. its snapshot or last-event image entity; otherwise the camera's current still) with "Live in a moment…", then fades to the live picture once it plays. Pick another picture in Settings → Overview → Doorbell → *While loading*.
- Doorbell: no colored frame around the box any more.

## 0.20.0 – 2026-12-08

- **Doorbell on the Overview:** pick a doorbell entity and a camera in Settings → Overview → Doorbell. While the doorbell is ringing (its state is the one you set, `on` by default), the Overview shows the camera live in the doodles' place, in the same card style with a glowing frame and a ringing bell. When the doorbell goes back to normal, the doodles return. **Open** shows the camera full screen.
- Works with binary sensors, sensors, switches and input booleans (ringing = a chosen state) and with event entities (shown for a chosen time after each ring). The live picture uses Home Assistant's own camera card (WebRTC/HLS when available), with the MJPEG stream as fallback.

## 0.19.0 – 2026-12-08

- **The header only shows what the page uses:** the calendar view switch (Month ▾) is only on the Calendar page; it slides in from the right when you open the Calendar and slides out to the right when you leave it. The family pills are shown on Calendar, Chores, Lists and Overview; on Meals and Doodles they slide up out of the way and the page grows into the space (and shrinks again when they slide back in).
- **The family pills filter chores and to-dos too:** switching a person off hides their chores (Chores page and Overview) and to-do items linked only to them (Lists page and Overview). The *Family* pill hides the "Anyone" chores. Items linked to nobody always show.

## 0.18.0 – 2026-12-08

- **Photos for family members:** edit a member → *Photo* → **Add photo** (camera or gallery on a phone or tablet). The card crops it to a square and it's used everywhere instead of the initial or emoji, also for members without a Home Assistant account. It wins over the *Person*'s picture; **Remove** goes back to that.
- Photos are saved in `<config>/family_calendar_photos` with random file names and removed when the photo is changed or the member is deleted.

## 0.17.1 – 2026-12-08

- Fix: on a wall tablet the keyboard closed right after tapping "Add…" (the Overview redrew itself when the keyboard made the screen smaller). The card now keeps its height while typing, and a redraw keeps the field, the text and the cursor.
- Only to-do lists offer the person button on items. Shopping and grocery lists don't by default; switch it per list in the list's settings (… → *Items can belong to family members*).
- Overview: the calendar no longer has a second frame inside its card.

## 0.17.0 – 2026-12-08

- **The Overview fits the screen:** it is never taller than the screen and never scrolls. The calendar and the boxes on the right are all cards with the same header, so their tops line up. Boxes share the height: what doesn't fit shows as "+N more" in the box header, and the doodle gets the space that's left. All lists are in one Lists box with a switcher. On phones the boxes sit two by two under the calendar.
- **The Overview calendar starts in Day view** (change it in Settings → Overview).
- **Start page in the card editor:** any page (Overview, Chores, Lists, ...) can be the start page, not only a calendar view. Settings → Home screen in the card still wins when it is set.
- **To-do items for family members:** tap the person icon next to an item (Lists page and Overview) to link it to one or more family members; their avatars show on the item. Stored in the integration, works with every to-do list.

## 0.16.0 – 2026-12-08

- **Overview page:** the calendar on the left (two thirds, in its own view) and, stacked on the right, the newest doodles (drawn stroke by stroke, then flipping to the next), today's chores, today's meals and to-do lists. Choose what it shows in Settings → Overview.
- **Sort the menu:** Settings → Menu moves pages up and down and hides them.
- **Home screen:** Settings → Home screen sets the page the card starts on and can go back to it (today, look-only pop-ups closed) after a chosen time without a touch. Forms being filled in stay open.
- These screen settings are stored in the integration and shared by every screen.

## 0.15.0 – 2026-12-08

- **Doodles know who is signed in:** if the Home Assistant user belongs to a family member (the *Person* in that member's settings), the card skips "Who's sending this?" and sends the doodle from them. Other users, such as a wall-tablet account, still pick the sender.
- **"Who's it for?" only lists people who can receive it:** Everyone, plus family members with a linked phone (never the sender). If nobody can be picked, the doodle goes to everyone right away.
- The member setting *Photo from* is now called *Person*.

## 0.14.1 – 2026-12-07

- Fix: the sender picked in "Who's sending this?" was lost when choosing "Who's it for?", so doodles went out as from "Family" (and the sender's own phone wasn't skipped).
- After sending, the card says which phones were notified (or that there was none / a phone no longer exists in Home Assistant). Each notification is also written to the Home Assistant log, including failures.
- Doodle notifications are no longer grouped, so each new doodle alerts on its own.

## 0.14.0 – 2026-12-07

- **Phones belong to family members:** edit a person → *Phones* (their Home Assistant Companion apps).
- **Send to everyone or to one person:** after "Who's sending this?" comes "Who's it for?". Everyone = all family members' phones except the sender's own; one person = only their phones ("Alex sent you a doodle 💌"). The sender's phones never get their own doodle.
- The playback shows "from … to …". The family calendar is no longer offered as a person's own calendar.

## 0.13.0 – 2026-12-07

- **Doodle notifications to phones:** Settings → *Doodle notifications* lists the Home Assistant Companion apps (`notify.mobile_app_*`). Ticked phones get a notification with sound and the doodle's picture for every new doodle.
- **Tap the notification and the doodle plays:** it opens the dashboard (the page where you switched the notifications on) and the card draws the doodle stroke by stroke.

## 0.12.0 – 2026-12-07

- **Doodles are saved as files in the media folder:** Media → My media → **doodles** (`/media/doodles`). Each doodle is a PNG picture (viewable in Home Assistant's media browser) plus a small `.json` with the strokes for playback (not listed by the media browser).
- **Nothing is deleted automatically any more** (the 40-doodle limit is gone). Delete a doodle in the card, or delete its picture in the media browser.
- Doodles from earlier versions are moved into the folder on the first start; their pictures are created the first time the card shows them.
- The `family_calendar_doodle` event now also carries the file name.

## 0.11.0 – 2026-12-07

- Doodles: **Send** is now the round button in the corner (where "+" is for events; dimmed until something is drawn). Tapping it asks **"Who's sending this?"** with large picture tiles (or Family). The "From" row under the board is gone, so the board is bigger.
- The recent-doodles row stops before the round button, so they never overlap.

## 0.10.3 – 2026-12-07

- Doodles + Panel app: only the drawing board blocks swipes again, so you can swipe away from the Doodles page anywhere else (tools, gallery, around the board). The whole-card block from 0.10.2 is removed.

## 0.10.2 – 2026-12-07

- Doodles + Panel app: while the Doodles tab is open the whole card is marked `data-panel-noswipe`, so a finger stroke that starts next to the drawing board (or on the tools) no longer swipes to another view.

## 0.10.1 – 2026-12-07

- Day view: in a person's column, their events use only that person's color (no split stripes).

## 0.10.0 – 2026-12-07

- **Everything is saved in Family** (with the "👪 Who" line). People who have their own calendar ticked in their settings get a **full copy** there, kept in sync (edit, remove from Who, delete).
- **No calendar section in the event editor any more.** "Who" starts with a **Family** pill (selected by default): picking people turns it off, removing the last person turns it back on, tapping Family clears the picks.
- The editor shows which personal calendars get a copy, and warns when a person's calendar is read-only in Home Assistant.

## 0.9.0 – 2026-12-07

- **No calendars added automatically any more.** Only these appear: the Family calendar, the calendars linked to family members, and other calendars you switch on yourself (Settings → Other calendars → eye).
- **Family members' calendars work behind the scenes:** they are never shown as calendars of their own (no chips, not in the view menu). Their events show as that person's (color, pill filter, Day column) and that person's copies are saved there.
- People without an own calendar: their events are saved once in Family with the "👪 Who" line (no extra copy).
- Settings → Calendars is split into "Family members' calendars" and "Other calendars".

## 0.8.2 – 2026-12-07

- Fix: events for people whose own calendar was **hidden** in Settings went to Family. Hiding a calendar now only affects the view: it's still used to save that person's copy, its copies are recognised (no duplicates on edit), and family events made by the card still show from it (its other events stay hidden).
- The editor now names the exact reason when a person's copy goes to Family: no calendar linked, or the calendar is read-only in Home Assistant (with where to allow read/write for Google).

## 0.8.1 – 2026-12-07

- Hiding a person with their pill also removes their color from shared events: the stripes (and single colors) only use the people currently shown.

## 0.8.0 – 2026-12-07

- **One event, a copy in each person's calendar:** an event for several people is saved in every picked person's own (linked) calendar, e.g. Alex's and Mia's Google calendars. People without an own calendar share one copy in Family. The copies are linked (a `(#…)` tag on the "👪 Who" line) and show as one striped event in the card.
- **Copies stay in sync:** editing changes every copy; taking a person off removes their copy from their calendar; adding a person creates one; deleting removes all copies (also "only this" / "this and following").
- Tapping one calendar in the editor saves only there ("Back to automatic" returns to copies).
- The editor warns when a picked person has no own calendar linked (their copy then goes to Family).

## 0.7.1 – 2026-12-07

- New events no longer default to the Family calendar: the calendar follows **Who** (a person's own calendar, or one all picked people share; otherwise Family). Tapping a calendar still overrides it.
- Editing an event no longer shows a calendar section: an event stays in its calendar.

## 0.7.0 – 2026-12-07

- **Edit events in Google calendars:** HA's Google Calendar can only add and delete events, so Edit was missing. Now Edit works there too: saving adds the changed event and then removes the old one (also "only this" / "this and following" for repeating events).
- **Several people = several colors:** an event for more than one person is split into equal color stripes, one per person (calendar, chips, dots, schedule, details). Google events tagged with "Who" use the people's colors too.
- **Phones:** dialogs stay above the on-screen keyboard and scroll the field you type in into view; the keyboard no longer pops up by itself when a form opens; fields use 16px text so phones don't zoom in.
- **Doodles + Panel app:** the drawing board is marked `data-panel-noswipe` and keeps touch events to itself, so drawing never swipes to another view.

## 0.6.3 – 2026-12-07

- Removed "Select days" (and dragging across days) for creating events on several days. Multi-day events are still made with the start and end date in the event editor.

## 0.6.2 – 2026-12-07

- Fix: today's column in Week and Day had no hour lines (its highlight replaced them).

## 0.6.1 – 2026-12-07

- Slimmer family pills: smaller picture, the open chores' emojis right after the name, name and "x of y chores left" centered next to the picture.

## 0.6.0 – 2026-12-07

- **Parent lock:** a PIN (4–8 digits) protects Settings (always) and, as chosen, chores, un-checking chores, rewards, redeeming, events, meals and deleting doodles. Number pad; unlocked for 5 minutes or until **Lock**. Checked by the integration (salted hash, wait after 5 wrong tries). Admin action `family_calendar.reset_pin` for a forgotten PIN.
- **Calendar look:** a bit more modern again: one soft rounded panel, a thicker divider under the day headers, bolder dates, today's column/cell highlighted, rounder events with a light shadow.

## 0.5.1 – 2026-12-07

- **Pills fill up:** each family pill is now a progress bar that fills with the person's color as their chores get done (no ring around the photo).
- **Family pill:** a full pill named "Family" like the others; it fills with today's "Anyone" chores and still shows/hides shared events.
- **Today / Tomorrow / Chores column removed** for good (also when `side_panel` was set), so the calendar is wider.
- **Minimal, cleaner calendar:** no tinted boxes or column cards; thin quiet lines that run up through the day headers; soft pastel events with normal text; today marked by its date circle only; calmer theme header.

## 0.5.0 – 2026-12-07

- **New look for Week and Day:** rounded day columns that run from the day header down (today tinted), softer hour lines, times like "8 am" / "6:30 pm" everywhere.
- **Family pills show chores:** progress ring, "2 of 5 chores left", open chores' emojis and stars to spend. The pills share the width and shrink with many people; tapping the emojis opens the chores. The separate calendar chips moved into the view menu.
- **View pill** next to the clock with a menu for Day / Week / Month / Schedule and calendar visibility. The "Today / Tomorrow" column is gone (option `side_panel`, now off).
- **Rewards:** Chores → Rewards. Create rewards with a star price for everyone or certain kids, see each person's stars to spend and progress, redeem (stars are spent) and undo. Sensors get `stars_balance`; redeeming fires `family_calendar_reward`.

## 0.4.1 – 2026-12-07

- Fix: the Doodles tab didn't show when the card config had a `tabs:` list saved before 0.4.0. `tabs` now only sets the order; new tabs always appear. To hide a tab use the new `hide_tabs` option (also in the visual editor as "Hide tabs").

## 0.4.0 – 2026-12-07

- **Draw a Doodle** (named like Skylight's feature): a Doodles tab with a drawing board (Pen, Marker, Neon, Rainbow; 3 sizes; colors; paper color; Undo, Redo, Reset; "From"). **Send** stores it as strokes; other screens pop it up and play it back. Gallery of recent doodles (replay, delete). Fires a `family_calendar_doodle` event.

## 0.3.0 – 2026-12-07

- **Lists use Home Assistant's to-do lists** (Shopping list, Local To-do, Google Tasks, ...) with live updates, instead of lists of their own. Settings → Lists: own name, icon, hide. The integration no longer creates `todo.family_calendar_*` entities and removes the old ones.
- **Family calendar in Google:** Settings → Family calendar picks where family events live (Home Assistant or e.g. a shared Google calendar), with a button to move the existing events there.
- **"Who" for events in Google and other calendars**, saved as a `👪 Who: ...` line in the description and read back for colors, filters and Day columns.
- **No extra calendars:** `calendar.family_calendar` only exists while family events are kept in HA, and a member calendar only for members without a linked calendar. Entities that are no longer needed are removed automatically.
- **Chores for several people at once:** pick several people and each gets their own copy.

## 0.2.0 – 2026-12-07

- **Link family members to Home Assistant calendars.** A member's edit form now lists every HA calendar (Google, CalDAV, Local Calendar...) to tick the ones that are theirs. A calendar can also belong to several people ("Belongs to" is now multi-select).
- Events of a linked calendar count as that person's: their color (automatic unless the calendar has its own), their filter chip, their column in the Day view.
- `calendar.family_calendar_<member>` now also includes the events of that member's linked calendars (read only there), so calendar triggers in automations see them.
- A calendar's color can be set back to automatic ("A").
- Fix: hidden calendars could not be edited.

## 0.1.0 – 2026-12-07

First version.

- Integration `family_calendar`: local storage, websocket API for the card, calendar entities (family + one per member, editable from HA's Calendar panel), to-do entities per list, a chores sensor per member.
- Card `custom:family-calendar-card`, served by the integration:
  - Month, Week, Day and Schedule views. Week and Day are 24-hour grids sized by duration, with an hour range that fits the events.
  - Family members with colors, emoji or photo, birthdays, and header filters.
  - Event editor: emoji, members, all-day, multi-day, repeat rules, color, location, notes. Add to several selected days at once.
  - Every other HA calendar (Google, CalDAV, ...) is shown automatically, with your own name, color, owner or hidden. A calendar picker lets you create events in a writable calendar, and those events can be edited and deleted from the card.
  - Chore chart with stars and confetti, shared lists, weekly meal plan.
  - Themes: `auto` (holiday or season per month) or a fixed theme, optional animation, background theme/transparent/glass.
  - Panel layout: full screen with an "Up next" column on wide screens.
