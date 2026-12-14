export const drawings = [
  {
    title: 'Standing seam roof at eaves',
    project: 'Orchard House',
    reference: 'A-502',
    revision: 'C',
    terms: 'metal zinc pitched edge gutter',
    note: 'Eaves junction at the south elevation. Check the roof plan for the extent of this detail.',
  },
  {
    title: 'Hipped bay window',
    project: 'Mill Lane',
    reference: 'A-314',
    revision: 'B',
    terms: 'hip roof frontage glazing sill',
    note: 'Bay window to the front room. The issue sheet lists the head and sill on the same drawing.',
  },
  {
    title: 'Brick parapet at flat roof',
    project: 'Yard Studios',
    reference: 'A-621',
    revision: 'D',
    terms: 'coping masonry wall edge upstand',
    note: 'Parapet along the courtyard. Cross-check the roof level against the relevant elevation.',
  },
];

function words(value) {
  return value.toLowerCase().match(/[a-z0-9]+/g) || [];
}

export function searchDrawings(query) {
  const tokens = words(query).filter((word) => !['a', 'the', 'at', 'with', 'for'].includes(word));

  if (!tokens.length) {
    return [];
  }

  return drawings.filter(({ title, project, reference, terms }) => {
    const index = words([title, project, reference, reference.replace('-', ''), terms].join(' '));

    return tokens.every((word) => index.some((item) => item.startsWith(word)));
  });
}
