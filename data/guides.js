export const resourcesPath = '/resources';
export const drawingService = '/services/technical-detail-search';

export const guides = [
  {
    slug: 'find-old-technical-drawings',
    category: 'Archive search',
    title: 'How to find old technical drawings when nobody remembers the project',
    seoTitle: 'How to Find Old Technical Drawings | William Purnell',
    description: 'Use a drawing register, remembered materials and revision history to trace a detail back to its source. A worked example for UK architecture practices.',
    updated: '2026-12-14',
    image: '/resources/archive-search.png',
    imageAlt: 'A roof search narrowed to a drawing reference and revision',
    intro: 'Start with the issue sheet. If a colleague remembers a junction but can’t name the job, a register of drawing titles can give you a shortlist before you open a single PDF.',
    example: 'You need a precedent for a standing seam roof at the eaves. The team remembers the material, but the archive is arranged by project number. Here’s how to work backwards using a fictional practice archive.',
    sections: [
      {
        id: 'clues',
        heading: 'Write down three clues',
        paragraphs: [
          'Ask the person who remembers the drawing what they would point to on the sheet. Separate the building element, the material and the junction. In this case they are roof, standing seam and eaves.',
          'Keep uncertain clues separate. “Probably a school” is useful when reviewing the shortlist, but a poor first filter. Someone may remember the project where they last used a detail rather than the project where it originated.',
        ],
      },
      {
        id: 'register',
        heading: 'Search titles before filenames',
        paragraphs: [
          'Open the drawing registers or issue sheets you have permission to use. Start with a broad term in the title column. Look at the wording that comes back before adding another term. If “eaves” returns nothing, try “roof edge” or “gutter”.',
          'In the sample archive, “roof” brings back a parapet, a bay window and an eaves junction. “Roof eaves” leaves one candidate. Record its project and drawing reference together. Another project may use exactly the same drawing number.',
        ],
        rows: [
          ['Roof', '3 candidates', 'Check titles across the sample archive.'],
          ['Roof + eaves', '1 candidate', 'Orchard House · A-502 · Rev C'],
          ['Source file', 'Review needed', 'Orchard House / Drawings / A-502-Rev-C.pdf'],
        ],
        caption: 'Fictional search trail from remembered words to a source file',
      },
      {
        id: 'check',
        heading: 'Check the issue record against the sheet',
        paragraphs: [
          'Open the original drawing and compare its title block with the register. Check the project, sheet number, revision, issue date and purpose. Look for later issues and withdrawal notes. A newer file timestamp alone cannot tell you which issue the project team intended to use.',
          'If the records disagree, flag the reference for the project lead. Keep the conflicting versions in place until the team resolves the discrepancy. Even a correctly identified drawing needs a fresh technical review before reuse.',
        ],
      },
      {
        id: 'repeat',
        heading: 'Make the next search easier',
        paragraphs: [
          'Keep a short list of useful search terms alongside the project reference, source location and date checked. Point back to the controlled original so colleagues can see later revisions. Follow the access rules of the source folder.',
          'Ask a colleague unfamiliar with the job to repeat the search without your help. If they find the sheet but cannot establish its status, fix the issue record first. If they spend most of the time opening registers, try indexing a small group of registers and compare the time taken.',
        ],
      },
    ],
    action: 'Try the fictional archive',
    anchor: 'demo',
  },
  {
    slug: 'cost-of-finding-drawings',
    category: 'Practice management',
    title: 'How much time does your practice spend finding drawings?',
    seoTitle: 'Calculate the Cost of Finding Drawings | William Purnell',
    description: 'Run a one-week drawing search study, estimate annual staff hours and compare the value of faster retrieval with the cost of changing your workflow.',
    updated: '2026-12-14',
    image: '/resources/search-cost.png',
    imageAlt: 'Example comparing a 14-minute drawing search with a four-minute search',
    intro: 'Time a handful of searches before buying a new tool. The useful question is how many minutes your team can recover on a typical job, including the time spent checking the result.',
    example: 'Imagine 20 people who each search five times a week. If the same task falls from 14 minutes to four, the team recovers 1,000 minutes in one week. These figures illustrate the calculation and are not a benchmark.',
    sections: [
      {
        id: 'log',
        heading: 'Keep a simple search log for one week',
        paragraphs: [
          'Include people who know the archive well and people who joined recently. Start timing when someone begins looking for a detail. Stop when they identify a source they can review or decide to abandon the search. Keep design work and the subsequent technical assessment separate.',
          'Use one row per search. Note time spent actively searching, whether a colleague helped and whether the correct revision was found. If someone waits an hour for a two-minute reply, record the delay separately from labour time. Avoid counting the same colleague’s minutes twice.',
          'The blank log below uses anonymous task codes. Keep project names, file paths and client information out of the log. Open it locally in a spreadsheet and retain it within your practice.',
        ],
        download: true,
      },
      {
        id: 'compare',
        heading: 'Compare equivalent tasks',
        paragraphs: [
          'Try a small change, such as searching issue sheet titles across several projects. Compare similar junctions and a similar mix of staff. Vary the order so people do not simply remember the answer from their first attempt.',
          'Report unsuccessful searches separately. If a new method looks faster because staff give up sooner, the shorter average is misleading. Check the success rate before using the difference in your estimate.',
        ],
        rows: [
          ['Original search', '14 min', 'Locate a candidate and check the issue.'],
          ['Trial search', '4 min', 'Repeat with a comparable task and an index.'],
          ['Difference', '10 min', 'Time potentially recovered per search.'],
        ],
        caption: 'Illustrative comparison for one successful search',
      },
      {
        id: 'calculate',
        heading: 'Convert minutes into annual capacity',
        paragraphs: [
          'Multiply the number of people by weekly searches per person, minutes saved per search and working weeks. Divide by 60 to get hours. Use weeks worked by a typical team member so annual leave is reflected once.',
          'With the example above, 20 × 5 × 10 × 46 ÷ 60 gives about 767 hours. At an assumed staff cost of £45 per hour, the unrounded hours represent £34,500 of annual capacity. Use a cost rate agreed with your practice manager. A client billing rate answers a different question.',
          'Test a conservative case too. If the improvement is only two minutes, the same calculation gives about 153 hours and £6,900. The decision may change considerably with one assumption.',
        ],
      },
      {
        id: 'decide',
        heading: 'Decide what a pilot needs to prove',
        paragraphs: [
          'List setup time, staff training, licence costs and ongoing upkeep. Then name the work that could use the recovered hours. A team may have more time for coordination while payroll stays exactly the same.',
          'If the main delay is permission to open the right folder, investigate access with the project lead. If the delay is identifying the right project, test a small index. Repeat the log after the pilot and compare time, success rate and interruptions before rolling it out.',
        ],
      },
    ],
    action: 'Calculate your own estimate',
    anchor: 'calculator',
  },
];

export function guidePath(guide) {
  return resourcesPath + '/' + guide.slug;
}

export function guideDate(guide) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(guide.updated));
}
