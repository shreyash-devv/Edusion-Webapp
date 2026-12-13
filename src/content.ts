/* ============================================================
   EDUSION: content
   Every string is real. The subject is a credible session:
   "CRISPR delivery vectors", written as an expert cheatsheet.
   ============================================================ */

export const SUBJECT = 'CRISPR delivery vectors'

export const SOURCES = [
  { name: 'Doudna_2024_review.pdf', type: 'pdf', status: 'ready', meta: '68 pages' },
  { name: 'Lecture 02: AAV tropism', type: 'yt', status: 'ready', meta: '1:42:09' },
  { name: 'LNP_formulation_notes.jpg', type: 'img', status: 'ready', meta: 'OCR · 2 pages' },
  { name: 'Trial readout Q3 (pasted)', type: 'txt', status: 'ready', meta: '4,120 words' }
] as const

export const BRIEF = {
  subject: SUBJECT,
  sub: '4 sources · 142 pages equivalent · generated in 38s',
  takeaways: [
    {
      lead: 'Delivery is the bottleneck, not the nuclease.',
      body: 'Editing efficiency in vitro routinely exceeds 80%. In vivo outcomes collapse to single digits outside liver and eye. The limiting variable is cargo arriving intact in the right cell type, not Cas9 activity.'
    },
    {
      lead: 'Three vector families, three failure modes.',
      body: 'AAV fails on cargo size and pre-existing immunity. Lipid nanoparticles fail on extrahepatic targeting. Virus-like particles and electroporation fail on scale and manufacturing consistency.'
    },
    {
      lead: 'Transient beats persistent for safety.',
      body: 'Ribonucleoprotein and mRNA payloads clear within days, which shortens off-target exposure. AAV-delivered Cas9 can persist for months, and persistence is now treated as a liability rather than a feature.'
    }
  ],
  concepts: [
    {
      t: 'Tropism',
      d: 'The tissue preference of a vector, set mostly by capsid surface residues in AAV and by ionizable lipid chemistry plus protein corona in LNPs.'
    },
    {
      t: 'Packaging limit',
      d: 'AAV carries ~4.7 kb of single-stranded DNA. SpCas9 plus promoter and guide occupies nearly all of it, which forces dual-vector splits or smaller nucleases.'
    },
    {
      t: 'Protein corona',
      d: 'The layer of serum proteins that adsorbs to a nanoparticle in circulation. ApoE adsorption routes LNPs to hepatocytes via LDL receptor, which is why liver is the default destination.'
    },
    {
      t: 'RNP delivery',
      d: 'Pre-assembled Cas9 protein plus guide RNA. No transcription or translation step, activity peaks within hours, clearance within roughly 72 hours.'
    },
    {
      t: 'Pre-existing immunity',
      d: 'Neutralizing antibodies against common AAV serotypes are present in 30–70% of adults depending on serotype and region, which excludes many patients from systemic dosing.'
    }
  ],
  facts: [
    'AAV packaging capacity: ~4.7 kb single-stranded. SaCas9 (3.2 kb) fits with a guide; SpCas9 (4.1 kb) does not fit with regulatory elements.',
    'LNP biodistribution without targeting ligands: >90% of dose to liver within 30 minutes of IV administration.',
    'Neutralizing antibody prevalence against AAV2 in adults: roughly 30–60%; AAV5 is lower, which is why AAV5 appears in systemic programmes.',
    'RNP editing window: peak activity 4–24 hours, protein largely cleared by 72 hours.',
    'Approved editing therapies to date use ex vivo electroporation of RNP into harvested cells, sidestepping in vivo delivery entirely.'
  ],
  process: [
    'Define the target cell type first. Vector selection is downstream of that decision, never upstream.',
    'Check cargo size against packaging limit. Over ~4.5 kb, AAV requires a dual-vector split or a compact nuclease.',
    'Screen for pre-existing neutralizing antibodies if the route is systemic AAV. Titre above threshold excludes the patient.',
    'Select payload format: RNP for shortest exposure, mRNA for moderate, DNA for sustained expression where persistence is acceptable.',
    'Measure on-target editing and off-target profile in the intended tissue, not in a proxy cell line.',
    'Confirm redosing strategy. AAV is effectively one-shot; LNPs and RNPs can be redosed.'
  ],
  relationships: [
    {
      t: 'Cargo size → vector choice',
      d: 'Packaging limit is the first hard constraint. It eliminates options before efficiency is even measured.'
    },
    {
      t: 'Lipid chemistry → tropism → dose',
      d: 'Ionizable lipid structure determines corona, corona determines destination, destination determines how much dose is wasted.'
    },
    {
      t: 'Payload persistence → off-target risk',
      d: 'Longer nuclease presence means more cumulative opportunity for off-target cuts. Transience is a safety lever.'
    }
  ],
  cheat: [
    'Delivery, not editing, is the rate-limiting step in vivo.',
    'AAV: high transduction, 4.7 kb ceiling, immunity problem, effectively one dose.',
    'LNP: redosable, easy manufacturing, liver by default, extrahepatic targeting unsolved.',
    'RNP ex vivo: highest control, works today, does not scale to solid tissue.',
    'Choose the cell type first. Everything else is a consequence.'
  ]
}

export const FLASHCARDS = [
  {
    q: 'Why does AAV packaging capacity rule out SpCas9 in a single vector?',
    a: 'AAV carries about 4.7 kb of single-stranded DNA. SpCas9 alone is roughly 4.1 kb, so once a promoter, poly(A) signal and guide cassette are added the construct exceeds the limit. Options: split across two vectors, or use a compact nuclease such as SaCas9.',
    src: 'Doudna_2024_review.pdf · p.14'
  },
  {
    q: 'What sends untargeted lipid nanoparticles to the liver?',
    a: 'ApoE adsorbs onto the particle surface in circulation, forming a protein corona that is recognised by hepatocyte LDL receptor. Over 90% of an untargeted IV dose reaches liver within 30 minutes.',
    src: 'LNP_formulation_notes.jpg · p.2'
  },
  {
    q: 'Why is payload transience treated as a safety feature?',
    a: 'Off-target cutting accumulates with nuclease exposure time. RNP clears in roughly 72 hours and mRNA within days, while AAV-delivered Cas9 can express for months. Shorter exposure means a smaller cumulative off-target window.',
    src: 'Lecture 02: AAV tropism · 51:20'
  },
  {
    q: 'What excludes a patient from systemic AAV dosing?',
    a: 'Pre-existing neutralizing antibodies above the assay threshold. Prevalence is roughly 30–60% for AAV2 in adults, which is why lower-seroprevalence serotypes such as AAV5 appear in systemic programmes.',
    src: 'Doudna_2024_review.pdf · p.31'
  },
  {
    q: 'Why do approved editing therapies avoid in vivo delivery?',
    a: 'They edit cells ex vivo by electroporating RNP into harvested cells, then reinfuse. This removes the delivery problem entirely at the cost of only working for accessible cell types such as haematopoietic stem cells.',
    src: 'Trial readout Q3 (pasted)'
  },
  {
    q: 'Define tropism in one sentence.',
    a: 'The tissue preference of a vector, set by capsid surface residues in AAV, and by ionizable lipid chemistry plus the resulting protein corona in lipid nanoparticles.',
    src: 'Lecture 02: AAV tropism · 08:04'
  },
  {
    q: 'What is the first decision in vector selection?',
    a: 'The target cell type. Vector, payload format and dosing strategy are all downstream consequences of that choice, never inputs to it.',
    src: 'Doudna_2024_review.pdf · p.7'
  },
  {
    q: 'Which vectors can be redosed?',
    a: 'Lipid nanoparticles and RNP-based approaches can be redosed. AAV is effectively one-shot because the first dose raises neutralizing antibodies that block subsequent administration.',
    src: 'Doudna_2024_review.pdf · p.33'
  },
  {
    q: 'What does the protein corona determine?',
    a: 'Where the particle goes. Corona composition follows lipid chemistry, and destination follows corona, so lipid design is effectively targeting design.',
    src: 'LNP_formulation_notes.jpg · p.1'
  },
  {
    q: 'When is a dual-vector AAV split required?',
    a: 'When the construct exceeds roughly 4.5 kb. The cost is that both vectors must reach the same cell, which multiplies the effective dose requirement.',
    src: 'Doudna_2024_review.pdf · p.15'
  },
  {
    q: 'What is the RNP editing window?',
    a: 'Peak activity between 4 and 24 hours after delivery, with the protein largely cleared by 72 hours.',
    src: 'Lecture 02: AAV tropism · 1:12:44'
  },
  {
    q: 'Summarise the field in one line.',
    a: 'Editing works. Delivery decides whether it matters.',
    src: 'Brief · Final Cheat Sheet'
  }
]

export const QUIZ = [
  {
    q: 'A construct measures 5.1 kb. Which option is viable in a single AAV vector?',
    opts: [
      'Use a stronger promoter to compensate',
      'None. It exceeds the ~4.7 kb packaging limit',
      'Increase the dose tenfold',
      'Switch to a different AAV serotype'
    ],
    right: 1,
    why: 'Packaging capacity is physical, not dose-dependent. Serotype changes tropism, not capacity. At 5.1 kb the options are a dual-vector split or a compact nuclease.'
  },
  {
    q: 'An untargeted LNP is dosed intravenously. Where does the majority of it go?',
    opts: ['Spleen', 'Lung endothelium', 'Liver hepatocytes', 'Bone marrow'],
    right: 2,
    why: 'ApoE in the protein corona is recognised by hepatocyte LDL receptor. Over 90% of the dose reaches liver within 30 minutes without targeting ligands.'
  },
  {
    q: 'Which payload format gives the shortest off-target exposure window?',
    opts: ['AAV-delivered DNA', 'mRNA', 'Pre-assembled RNP', 'Plasmid DNA'],
    right: 2,
    why: 'RNP is active within hours and largely cleared by 72 hours. mRNA persists for days; AAV-delivered DNA can express for months.'
  },
  {
    q: 'Why is AAV effectively a one-shot vector?',
    opts: [
      'The capsid degrades permanently after use',
      'The first dose raises neutralizing antibodies that block redosing',
      'Regulators only approve single doses',
      'Editing is irreversible so redosing is pointless'
    ],
    right: 1,
    why: 'Humoral response to the capsid after the first administration neutralizes subsequent doses. LNPs and RNPs avoid this and can be redosed.'
  },
  {
    q: 'What should be decided first when designing an in vivo editing strategy?',
    opts: ['The nuclease', 'The target cell type', 'The promoter', 'The manufacturing route'],
    right: 1,
    why: 'Vector, payload format and dose all follow from the target cell type. Choosing a nuclease first constrains the problem in the wrong order.'
  }
]

export const CHAT_SEED = [
  {
    who: 'me',
    text: 'Does the brief overstate how bad extrahepatic LNP targeting is?'
  },
  {
    who: 'ai',
    html:
      'No, the sources are consistent on this. Lecture 02 puts untargeted biodistribution at <b>above 90% liver within 30 minutes</b>, and the formulation notes describe ApoE corona routing as the default pathway rather than an artefact.<br><br>The one qualification worth adding: the notes mention <b>selective organ targeting via ionizable lipid tuning</b> as an active direction, with lung and spleen results in animals. That is early, not a solved problem. I have not extrapolated beyond what the sources claim.',
    cites: ['Lecture 02 · 14:32', 'LNP_formulation_notes.jpg · p.2']
  }
]

export const CHAT_REPLIES: Record<string, { html: string; cites: string[] }> = {
  default: {
    html:
      'That is not covered in the four sources on this session. I will not answer from outside them.<br><br>The closest material is the vector comparison in <b>Doudna_2024_review.pdf</b> (pp. 12–34) and the tropism discussion in <b>Lecture 02</b>. Add a source and I will read it in.',
    cites: ['Doudna_2024_review.pdf · pp.12–34']
  },
  aav: {
    html:
      'AAV in these sources comes down to three constraints. <b>Capacity</b>: about 4.7 kb, which SpCas9 plus regulatory elements exceeds. <b>Immunity</b>: neutralizing antibody prevalence of roughly 30–60% for AAV2 in adults, excluding many patients from systemic dosing. <b>Redosing</b>: effectively impossible after the first administration.<br><br>The review is direct about the trade: AAV buys high transduction efficiency and pays for it in flexibility.',
    cites: ['Doudna_2024_review.pdf · p.14', 'Doudna_2024_review.pdf · p.31']
  },
  lnp: {
    html:
      'Lipid nanoparticles invert the AAV trade-off. They are <b>redosable</b>, manufacturing is comparatively straightforward, and cargo size is not a hard ceiling. The cost is targeting: without ligands, ApoE corona sends over 90% of an IV dose to hepatocytes within 30 minutes.<br><br>The formulation notes list ionizable lipid tuning for lung and spleen as active work, still animal-stage and not clinical.',
    cites: ['LNP_formulation_notes.jpg · p.2', 'Lecture 02 · 14:32']
  },
  rnp: {
    html:
      'RNP means Cas9 protein pre-assembled with its guide, so there is no transcription or translation step. Activity peaks between <b>4 and 24 hours</b> and the protein is largely cleared by <b>72 hours</b>.<br><br>That short window is the point: off-target cutting accumulates with exposure time, so transience is a safety lever. Every approved editing therapy to date uses ex vivo RNP electroporation.',
    cites: ['Lecture 02 · 1:12:44', 'Trial readout Q3 (pasted)']
  },
  offtarget: {
    html:
      'The sources frame off-target risk as a function of <b>exposure duration</b> rather than nuclease fidelity alone. RNP clears in about 72 hours; AAV-delivered Cas9 can express for months, giving a far larger cumulative window.<br><br>The review is explicit that persistence is now treated as a liability rather than a durability benefit.',
    cites: ['Doudna_2024_review.pdf · p.22']
  }
}

export const MINDMAP = {
  root: 'CRISPR delivery vectors',
  nodes: [
    { id: 'aav', label: 'AAV', x: 300, y: 62, w: 74 },
    { id: 'aav1', label: '4.7 kb ceiling', x: 470, y: 26, w: 108 },
    { id: 'aav2', label: 'Pre-existing immunity', x: 470, y: 74, w: 152 },
    { id: 'aav3', label: 'One-shot only', x: 470, y: 122, w: 104 },
    { id: 'lnp', label: 'Lipid nanoparticles', x: 300, y: 176, w: 136 },
    { id: 'lnp1', label: 'ApoE corona → liver', x: 500, y: 176, w: 146 },
    { id: 'lnp2', label: 'Redosable', x: 500, y: 224, w: 86 },
    { id: 'rnp', label: 'RNP ex vivo', x: 300, y: 282, w: 96 },
    { id: 'rnp1', label: '72 h clearance', x: 470, y: 282, w: 108 },
    { id: 'rnp2', label: 'Approved therapies', x: 470, y: 330, w: 138 }
  ],
  edges: [
    ['root', 'aav'],
    ['root', 'lnp'],
    ['root', 'rnp'],
    ['aav', 'aav1'],
    ['aav', 'aav2'],
    ['aav', 'aav3'],
    ['lnp', 'lnp1'],
    ['lnp', 'lnp2'],
    ['rnp', 'rnp1'],
    ['rnp', 'rnp2']
  ]
}

/* ============================================================
   Translated versions of the two blocks the landing page shows.
   Both take the request's translator (useT()) and return the same
   shape as the constants above, with the text pulled from land.*.
   ============================================================ */
type Tr = (key: any, vars?: Record<string, string | number>) => string

export const brief = (tr: Tr) => ({
  subject: tr('land.cmp_title'),
  sub: tr('land.c_brief_sub'),
  takeaways: [
    { lead: tr('land.c_t1_lead'), body: tr('land.c_t1_body') },
    { lead: tr('land.c_t2_lead'), body: tr('land.c_t2_body') },
    { lead: tr('land.c_t3_lead'), body: tr('land.c_t3_body') }
  ],
  concepts: [
    { t: tr('land.c_c1_t'), d: tr('land.c_c1_d') },
    { t: tr('land.c_c2_t'), d: tr('land.c_c2_d') },
    { t: tr('land.c_c3_t'), d: tr('land.c_c3_d') },
    { t: tr('land.c_c4_t'), d: tr('land.c_c4_d') }
  ],
  facts: [tr('land.c_f1'), tr('land.c_f2'), tr('land.c_f3')],
  process: [tr('land.c_p1'), tr('land.c_p2'), tr('land.c_p3'), tr('land.c_p4')],
  cheat: [tr('land.c_cheat1'), tr('land.c_cheat2'), tr('land.c_cheat3'), tr('land.c_cheat4'), tr('land.c_cheat5')]
})

/* The map is drawn in a 660×380 viewBox. A box is as wide as its English
   original unless the translated label needs more room; Devanagari runs
   wider per character, and nothing is allowed past the right edge. */
const nodeWidth = (label: string, base: number, x: number) => {
  const deva = /[ऀ-ॿ]/.test(label)
  const estimate = Math.round(label.length * (deva ? 5.6 : 4.8) + 21)
  return Math.max(base, Math.min(estimate, 650 - x))
}

const MM_GEO = [
  { id: 'aav', key: 'land.mm_aav', x: 300, y: 62, w: 74 },
  { id: 'aav1', key: 'land.mm_aav1', x: 470, y: 26, w: 108 },
  { id: 'aav2', key: 'land.mm_aav2', x: 470, y: 74, w: 152 },
  { id: 'aav3', key: 'land.mm_aav3', x: 470, y: 122, w: 104 },
  { id: 'lnp', key: 'land.mm_lnp', x: 300, y: 176, w: 136 },
  { id: 'lnp1', key: 'land.mm_lnp1', x: 500, y: 176, w: 146 },
  { id: 'lnp2', key: 'land.mm_lnp2', x: 500, y: 224, w: 86 },
  { id: 'rnp', key: 'land.mm_rnp', x: 300, y: 282, w: 96 },
  { id: 'rnp1', key: 'land.mm_rnp1', x: 470, y: 282, w: 108 },
  { id: 'rnp2', key: 'land.mm_rnp2', x: 470, y: 330, w: 138 }
] as const

export const mindmap = (tr: Tr) => {
  const rootLabel = tr('land.mm_root')
  return {
    root: { id: 'root', label: rootLabel, x: 26, y: 118, w: nodeWidth(rootLabel, 132, 26) },
    nodes: MM_GEO.map((n) => {
      const label = tr(n.key)
      return { id: n.id, label, x: n.x, y: n.y, w: nodeWidth(label, n.w, n.x) }
    }),
    edges: MINDMAP.edges
  }
}
