# Phase 3 · Demonstrate Technical Detail Search

[Progress](README.md) · Weeks 4–6 · Depends on the Phase 2 service journey

Goal — let a practice see how a remembered detail leads back to a drawing and estimate the commercial value before a call.

## Morning review · 14 December 2026

Open the [fictional archive](http://localhost:3000/services/technical-detail-search#demo). Search for “roof” to see all three records, then “roof eaves” to isolate Orchard House A-502 revision C. “Hipped bay” returns Mill Lane A-314 revision B. “Brick parapet” returns Yard Studios A-621 revision D. Choose a result, check the sample path, then reset. The search matches keywords and prefixes on this page. It does not connect to a real archive.

Watch the one-minute silent walkthrough with captions. Check the terms and the fictional references for suitability. In the [calculator](http://localhost:3000/services/technical-detail-search#calculator), confirm the sample working weeks, loaded hourly cost and likely minutes saved. Replace estimates with timed examples before making a sales claim. No measured client outcome is implied.

### Before sharing

- Will reviews the fictional records, walkthrough, existing delivery conditions and calculator assumptions. Keep client files, claims, testimonials, platform promises and prices out until approved.
- With analytics accepted, verify demo_started, demo_completed, calculator_completed, booking_clicked and booking_confirmed in GA4 DebugView. Register service, entry_page and entry_campaign as event-scoped custom dimensions. Consent starts attribution in the current tab. Direct bookings can lack an entry label. Search text and financial inputs are excluded.
- Use utm_source=linkedin and utm_medium=organic_social with one recognised utm_campaign per destination. Use drawing-demo for #demo, drawing-calculator for #calculator and drawing-guide for a resource article. Add the query before any fragment. No posts have been sent.
- Compare sessions with a started search against sessions with a selected result. Compare those sessions with booked and qualified calls separately. Keep the original 28-day baseline and log each release date.

## Will · Evidence and sales assets

- Supply three representative searches, approved fictional drawing references and expected results. Confirm supported formats, storage, permissions, price range, timeline conditions and ongoing costs. Do not provide confidential archives.
- Review examples for professional suitability and approve the warning that historical details require a fresh technical review. Obtain written client permission before publishing any attributed result.
- Record or approve a captioned 60–90 second walkthrough with transcript. Show folder search, query, result and source drawing. Validate calculator assumptions and approve a demonstration case study if client evidence is unavailable.
- Publish approved LinkedIn material with separate campaign tags for demonstration, guide and calculator. Keep an anonymised list of sales objections.

## Codex · Delivery sequence

1. Extend app/services/technical-detail-search/page.js with a small interactive example backed by local fictional fixtures. Support sample searches, keyboard selection, revision/source details, no matches and reset. No uploads or live customer data. Label the simulation throughout.
2. Reuse lib/roi-calculations.js and components/ArchitectureROICalculator.js where suitable. Calculate annual hours from staff × weekly searches × minutes saved × working weeks ÷ 60. Multiply by hourly cost for capacity value. Show assumptions, validate inputs, handle zero and distinguish capacity from realised savings.
3. Add a lightweight video poster, explicit playback, captions and transcript. Write a case study covering context, baseline, implementation, limits, results and the relevant booking link. Add FAQs with approved statements only.
4. Measure demo_started, demo_completed and calculator_completed after consent. Send no query text, uploaded data or commercial inputs. Segment detail-search bookings by landing page and campaign.
5. Test fixtures, empty results, reset and calculator boundaries. The example 20 × 5 × 10 × 46 ÷ 60 yields about 767 hours and £34,500 at £45/hour before rounding. Test mobile, keyboard, media loading and booking.

## Exit

A visitor can find a sample detail, identify its source, understand limitations, calculate potential capacity and book the matching call. Verify no private files, fabricated results or third-party video on initial load. Record delivery, demo completion and qualified calls in the tracker before scaling promotion.
