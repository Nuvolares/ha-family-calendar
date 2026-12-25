# Family Calendar

A family calendar for Home Assistant, made for a wall tablet: big Month, Week, Day and Schedule views, a color per family member, a chore chart with stars, your lists and a meal plan. It uses what you already have in Home Assistant: your calendars (Google Calendar, iCloud via CalDAV, Local Calendar, ...) and your to-do lists appear in it automatically, and it doesn't add calendars or lists where you already have one.

It is one custom integration that also serves its own dashboard card (`custom:family-calendar-card`), so there is no extra dashboard resource to add.

## Features

**Calendar**
- **Views:** Month, Week, Day and Schedule (the next 14 days). Switch with the view pill next to the clock (e.g. "Week ▾"); its menu also shows or hides the other calendars.
- **Week and Day are 24-hour time grids** in a clean, modern style: one soft rounded panel, a strong divider under the day headers, thin column lines, a light highlight down today's column, soft pastel events, times like "8 am". Blocks are as tall as the event is long. The visible hours fit the events: 7 AM–9 PM by default, wider when something starts earlier or ends later. The grid fills the screen, so there's no scrolling.
- **Day view** has one column per family member, plus "Family" for events without anyone assigned.
- **Family members** each have a color, an emoji or a photo (uploaded in the member's settings, or the picture of their `person` entity), and an optional birthday (shown every year 🎂). Their pills at the top fill up like a progress bar as today's chores get done, and show "2 of 5 chores left", the open chores' emojis and their stars. The pills share the card's width and drop details when there are many. Tap a pill to hide or show that person's events, chores and the to-dos linked to them; tap the chore emojis to open their chores. The pills are only shown on pages they filter (not on Meals and Doodles), and the view switch only on the Calendar.
- **Events:** title, emoji, who, all-day or timed, multi-day, repeat (daily, weekdays, weekly on chosen days, every 2 weeks, monthly, yearly, with an optional end date), color, location and notes. Repeating events can be changed or deleted for "only this", "this and following" or "all".
- **US holidays** in the calendar (can be turned off), plus your own with `custom_holidays`.

**Other calendars**
- Nothing is added automatically. **Family members' calendars** (linked in a person's settings) work behind the scenes: their events show as that person's, and that person's events are saved there. **Other calendars** only appear when you switch them on (Settings → Other calendars → eye).
- In **Settings → Calendars** give each one **your own name** (the calendar's own name is only used when you leave yours empty), a **color**, the **people** it belongs to (one or more, or the whole family), or **hide** it.
- Or link from the person: edit a family member and tick **their calendars**. Their events then show in that person's color and filter, in their Day view column, and in `calendar.family_calendar_<member>`.
- Events for several people are split into equal color stripes, one per person.
- **Always in Family, plus personal copies:** every event is saved in the Family calendar with "👪 Who". People with their own calendar ticked in their settings also get a full copy there, kept in sync. In the editor, "Who" starts with a **Family** pill; picking people turns it off. (Older note: an event for Alex and Mia is saved in Alex's and Mia's linked calendars (people without one share a copy in Family). The copies are linked and shown as one event; editing, removing a person or deleting keeps all copies in sync. Tap a single calendar card to save only there. The cards: **Family** or any calendar that accepts new events, such as a Google calendar. Events in those calendars can be edited and deleted from the card too. Calendars that can only add and delete (like Google in HA) are edited by adding the new version and removing the old one.
- **"Who" also works in Google:** Google has no family-member field, so the card adds a last line to the event's description, e.g. `👪 Who: Alex, Mia`, and reads it back. Those events then show in the person's color, filter and Day column.

**The Family calendar in Google**
- **Settings → Family calendar** decides where events of the whole family live: in Home Assistant (default) or in one of your calendars, e.g. a shared Google calendar. Then "Family" in the event editor saves there.
- **Move N family events to …** copies the events already stored in Home Assistant to that calendar and removes them here. Single dates removed from a repeating event are not carried over.

**Chores, lists, meals**
- **Chores:** a column per member with a progress bar. Chores can repeat every day, on weekdays, on chosen days, once a month, or happen once, and each one is worth 1–5 ⭐. Tap a chore to check it off (with confetti). Pick **several people** when you create a chore to give each of them their own copy.
- **Chores list:** Chores → **Chores** lists every chore once with everyone it's assigned to, sorted by how often it repeats, so a monthly or one-time chore is easy to find. New chores are added there with +; Today is for checking off. When you edit a chore shared by several people and **only remove people**, they no longer have it. If you **remove people and change something**, the removed people keep the chore as it was and the changed one becomes a new chore for the people still picked.
- **School breaks & vacations:** New event → **School break** or **Vacation** (from–until, for the family or certain people). They show on the calendar with shaded days. Each chore has an **On breaks** setting: always, not on school breaks or vacations (homework), not on vacations, or only on school breaks (summer chores). Resting chores don't count as missed. A linked school calendar can supply the breaks too: Settings → Calendars → the calendar → **Use its breaks for chores** (all-day events like "Winter Break" or "No School").
- **Chore summary for parents:** mark the kids in their member settings, then pick the parents in Settings → Chores. The kids' ticked-off chores are collected and sent to the parents' phones as one message every 30, 60 or 120 minutes (nothing when nothing was done). *Send test* tries it.
- **Rewards:** Chores → **Rewards**. Create rewards with a star price (e.g. 🍦 Ice cream = 10 ⭐), for everyone or for certain kids. Each person sees their stars to spend, how close they are to each reward, and **Redeem** spends the stars. Recently redeemed rewards can be undone. Redeeming fires a `family_calendar_reward` event.
- **Lists:** your Home Assistant to-do lists (Shopping list, Local To-do, Google Tasks, ...), with live updates. An item's note shows under it (for example how much of it a recipe needs), and links in it can be tapped. Add, check off, remove and clear completed items. On to-do lists, tap the person icon next to an item to link it to family members (their avatars show on the item); shopping and grocery lists don't have it unless switched on in the list's settings. In **Settings → Lists** give a list your own name and icon, or hide it. New lists are made in Home Assistant (e.g. the Local To-do integration) and show up automatically.
- **Arrival reminders:** in a list's settings pick one or more zones (e.g. your grocery stores) and the family members it's for. When they arrive there, their phones get the list's open items with a sound; tapping it opens that list in the card. Needs the member's *Person* (location) and *Phones*. *Send test* sends it to one family member's phones right away.
- **Meals:** a week plan **by day**: each day lists its meals, + adds another (Settings → Meals can switch to Breakfast, Lunch, Dinner, Snack). Tap a meal to change it, or pick one:
  - **Type or recent:** type the meal, or pick one you planned lately. Always there.
  - **Collections** and **Search** (only when the [Cookidoo](https://www.home-assistant.io/integrations/cookidoo/) integration is set up): your Cookidoo collections, a collection called *Favorites* first, and a search of all Cookidoo recipes, with pictures and cooking times. A picked recipe shows a chef's hat in the grid and links to the recipe.
  - **Add ingredients:** for a picked recipe, puts its ingredients on a list you choose (shopping lists first). Each one says how much is for the recipe, e.g. *1/4 gal for Tomato soup*; an item already on the list gets the recipe added to its note instead of a second copy. Water is left out.
  - **Cookidoo week planner** (Settings → Meals, off until you switch it on): a recipe planned here is added to that day in Cookidoo and its ingredients to Cookidoo's shopping list (with [List Sync](https://github.com/Nuvolares/ha-list-sync) they reach your shopping list, with how much is for which recipe). A recipe planned in the Cookidoo app shows up here on its day. Removing a meal on either side removes it on the other, and its ingredients leave the shopping list unless the recipe is planned on another day too. Typed meals stay here only. With the switch on, ingredients don't need the *Add ingredients* button.
  - Without Cookidoo, or when it's not reachable, the meal plan works as before: type the meal. Changes for Cookidoo wait and are sent when it's back.

**Draw a Doodle**
- The **Doodles** tab is a drawing board for the whole family: draw with a finger or mouse, pick a line type (**Pen, Marker, Neon, Rainbow**), a size, a color and the paper color, with **Undo, Redo** and **Reset**.
- **Send** (the round button in the corner) asks who is sending it, with big picture tiles, and saves the doodle. Every other screen with the card shows it as a pop-up that **plays the drawing back** stroke by stroke (turn this off with `doodle_popup: false`).
- **Recent doodles** are listed under the board: tap one to play it again or delete it.
- **Saved in your media folder:** every doodle is a PNG in **Media → My media → doodles** (`/media/doodles`, viewable in Home Assistant's media browser) plus a small `.json` with the strokes for playback. Nothing is deleted automatically: delete a doodle in the card, or delete its picture in the media browser.
- **Phone notifications:** give each family member their phones (edit a person → *Phones*, from your Home Assistant Companion apps; the phones signed in with their *Person*'s account are ticked automatically). When sending, pick who it's from and who it's for: **everyone** (all phones except the sender's) or **one person** with a linked phone (only their phones). When a family member is signed in to Home Assistant (their *Person* in the member settings), the doodle is sent from them without asking. The notification has sound and the doodle's picture; tapping it opens the dashboard and plays the drawing stroke by stroke.
- Each sent doodle also fires a `family_calendar_doodle` event in Home Assistant (with `id`, `by` and `file`) for your own automations.

**Overview and home screen**
- The **Overview** page puts the calendar on the left (two thirds of the width, Day view unless you pick Week, Month or Schedule) and stacks boxes on the right: **Doodles** (the newest ones, each drawn stroke by stroke and then flipped to the next), **today's chores** (tap to check off), **today's meals** and your **to-do lists** (one box, switch between lists; check off and add items). Pick what it shows in **Settings → Overview**.
- The Overview always fits the screen and never scrolls: what doesn't fit in a box shows as "+N more".
- **Doorbell:** in **Settings → Overview → Doorbell** pick the doorbell entity, the state that means "ringing" (default `on`; for an `event.*` entity: how long to show it after a ring) and a camera. While it rings, the Overview shows the camera live where the doodles are (the last picture of the camera's device until the stream plays); afterwards the doodles come back. A ding-dong plays on every screen with the card (can be switched off), and **Additional actions** switch on or press entities on each ring, e.g. a wall tablet's Fully Kiosk *Screen* switch; Home Assistant runs those itself, even with no dashboard open.
- **Settings → Menu:** sort the pages of the side menu with the arrows and hide the ones you don't use.
- **Settings → Home screen:** the page the card starts on, and whether it goes back there (to today, closing pop-ups that are only being looked at) after 30 seconds to 30 minutes without a touch. Forms being filled in are never closed.
- These settings are stored in the integration, so every screen with the card uses them.

**Kids**
- Mark a family member as **Kid** in their settings. When the card is opened with that kid's own Home Assistant account (their *Person*), their limits apply: which events they see (their own, their own and family, or everyone's), whether they may add or change events, which pages are in their menu, the meal plan (hidden, view only or editable) and which lists they see. On to-do lists they see only the items linked to them, in Chores only their own chores. No Settings, no creating or changing chores and rewards. Doodles always work. The integration enforces the limits too (except for lists, which Home Assistant writes directly).

**Parent lock**
- **Settings → Parent lock:** set a 4–8 digit PIN and tick what it protects: creating/editing/deleting chores, un-checking done chores, creating/editing/deleting rewards, redeeming rewards, events, the meal plan, deleting doodles. **Settings is always protected** once a PIN is set.
- A protected action shows a number pad. The right PIN unlocks for 5 minutes; a green **Lock** pill in the header locks again right away.
- The PIN is checked by the integration (stored only as a salted hash; 30 s wait after 5 wrong tries). Lists and events in other calendars (e.g. Google) are written by Home Assistant directly, so for those the lock only works in the card. Anyone with Home Assistant admin access can still change things in HA itself: this is a family lock, not account security.
- **Forgot the PIN?** An HA admin can run the action `family_calendar.reset_pin`.

**Look**
- **Themes:** `auto` changes the look every month to fit its holiday or season (New Year, Valentine's, St. Patrick's, Easter and spring, May flowers, summer, Fourth of July, late summer, autumn, Halloween, Thanksgiving, Christmas). You can also fix one theme: those, or `classic`, `midnight`, `ocean`, `forest`, `sunset`, `blossom`, or `ha` (your HA colors). Optional theme animation: falling snow, leaves, hearts and so on.
- **Background:** `theme` (normal card), `transparent` or `glass` (frosted).
- **Panel view:** as the only card of a *Panel* view, it fills the screen.
- On narrow screens the tabs move to the bottom and dialogs open as bottom sheets.

## Home Assistant entities

| Entity | What it is |
|---|---|
| `calendar.family_calendar` | Family events stored in HA. Works in HA's Calendar panel and in calendar triggers. **Only exists while the Family calendar is kept in HA**, not when it's connected to e.g. Google. |
| `calendar.family_calendar_<member>` | Events of one family member, including the Google family events tagged with them. **Only for members without a linked calendar of their own.** |
| `sensor.family_calendar_<member>_chores` | Chores still open today. Attributes: `done`, `total`, `left`, `stars_week`, `stars_total`, `stars_balance` (stars left to spend). |

Example: keep a Nintendo Switch suspended until the chores are done, with a trigger on `sensor.family_calendar_alex_chores` dropping to `0`.

## Install

1. Copy `custom_components/family_calendar` to `/config/custom_components/family_calendar`, or add this repository to HACS as a custom repository of type *Integration*.
2. Restart Home Assistant.
3. **Settings → Devices & services → Add integration → Family Calendar.**
4. Add a dashboard view of type **Panel (single card)** with the card. See [`examples/panel_view.yaml`](examples/panel_view.yaml).
5. Open the card's **Settings** (⚙ in the left rail) and add your family members. Other calendars are already there.

To add Google calendars: **Settings → Devices & services → Add integration → Google Calendar**. Each calendar you choose becomes a `calendar.*` entity, which then appears in the card. For iCloud use **CalDAV** with an app-specific password.

## Card options

| Option | Default | |
|---|---|---|
| `start_page` | first page in the menu | `overview`, `calendar`, `chores`, `lists`, `meals`, `doodles` (Settings → Home screen wins when set) |
| `default_view` | `month` | calendar view: `day`, `week`, `month`, `schedule` |
| `theme` | `auto` | see Themes |
| `month_themes` | – | override `auto` per month, e.g. `{ 8: autumn }` |
| `background` | `theme` | `theme`, `transparent`, `glass` |
| `look` | `theme` | `theme`, or `dusk`: solid charcoal and gold, like the Dusk dashboard |
| `show_date` | `true` | The big date on top |
| `effects` | `false` | theme animation |
| `layout` | `auto` | `auto` (full screen in a Panel view), `panel`, `card` |
| `height` | – | e.g. `100dvh` in kiosk mode; empty = automatic |
| `hide_tabs` | – | tabs to hide: `overview`, `calendar`, `chores`, `lists`, `meals`, `doodles` (Settings → Menu wins once used) |
| `tabs` | – | only the order of the tabs; new tabs always appear unless hidden (Settings → Menu wins once used) |
| `doodle_popup` / `doodle_popup_seconds` | `true` / `30` | pop up doodles sent from another screen |
| `first_day` | `sunday` | or `monday` |
| `time_format` | `auto` | `12`, `24` |
| `day_start_hour` / `day_end_hour` | `7` / `21` | smallest hour range of the Day/Week grid |
| `day_columns` | `members` | Day view columns per member, or `single` |
| `month_max_events` | `4` | events per day cell before "+N more" |
| `schedule_days` | `14` | |
| `holidays` | `us` | or `none` |
| `custom_holidays` | – | `[{ date: "MM-DD" or "YYYY-MM-DD", name, emoji }]` |
| `meal_slots` | Breakfast, Lunch, Dinner, Snack | |
| `weather_entity` | – | current weather in the header |
| `auto_calendars` | `true` | show all other HA calendars automatically |
| `calendars` | – | YAML settings for other calendars: `[{ entity, name, color, member, hidden }]` |
| `show_clock`, `show_version` | `true`, `false` | |

Most options are also available in the card's visual editor.

## Development

- `node --test` runs the card's unit tests (dates, holidays, themes, repeat rules, time grid).
- `pytest tests` runs the recurrence tests (needs `python-dateutil`).
- CI runs hassfest, HACS validation, Ruff and both test suites.
