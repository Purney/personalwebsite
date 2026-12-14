# Phase 3 · Demonstrate Technical Detail Search

[Progress](README.md) · Weeks 4–6 · Depends on the Phase 2 service journey

Goal — let a practice see how a remembered detail leads back to a drawing and estimate the commercial value before a call.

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
