# Website builder: proposed next steps

Design for a first-time visitor on a phone, then for the church editor. The homepage should answer **when, where, and what to expect** before showing the archive. A richer demo should show the breadth of Flocki, not the full internal calendar.

## 1. Make the editor predictable

- Separate **Design** (theme, colour, logo, wide header) from **Pages & menu** (one page or multiple pages; publish, reorder or hide individual links).
- In a later pass, put a labelled reorder list beside the preview and group controls into **Design**, **Pages & menu**, and **Connected content**. Keep media selection in context and publication history behind a separate action.
- Make each page's state explicit: **In menu**, **Not in menu**, **Hidden**, or **Needs content**. A page omitted from the menu can still be linked; Hidden means not available to visitors. Changing the menu label must not change links.
- Add a crop/focal-point control with an independent phone crop if necessary so a scenic desktop header doesn't lose the subject on mobile. Preserve the theme's existing treatment unless an editor picks panoramic.
- Keep saving the draft distinct from publishing. Before publishing, show the actual menu, connected sections with no content, and what changes from live.

## 2. Use Flocki as the source of truth

| Visitor section | Proposed behavior |
|---|---|
| Visit | Show the next opted-in service with local time and directions. Add editable parking, accessibility and children’s information, and regular service times without manufacturing dates. |
| Upcoming | Three nearest public items on Home, full list on Events. Respect the configured window, immediate flag, and next occurrence per recurring series. Handle cancellations and moves from the source. |
| Messages | One latest approved message on Home; searchable archive by series, passage, speaker and date. Allow a reviewed public summary and video, not internal notes. |
| Ministries | Add a few cards from explicit public profiles: name, short description, approved image and public contact or interest link. Never use membership or roster records. |
| Contact | Reuse approved public church contact and address fields, with a website-specific override where needed. |

Give each connected block a preview, count, explanation when empty and an edit-source link. Keep the separate public read API and visibility gates. Do not add private sermon manuscripts, member details, rosters, private locations or internal notes to public schemas. Test that withdrawing public approval removes feed entries.

## 3. Show the range without crowding CityChurch

Use a panoramic homepage with **Plan your visit**, then next service, a short introduction, up to three approved events, one latest approved sermon, and contact. Suggested menu: **Home · Visit · About · Events · Sermons**. Keep ministry cards on About unless they earn a dedicated link. Only include sections with approved content. If isolated sample data is needed, label it as demo content, and do not mix it with a real church's data.

Verify the editor and published views on phone and desktop, including access without sign-in, page links, navigation order, crop, and an all-empty feed. Do not use the shared single-church database to seed a second church.
