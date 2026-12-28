/**
 * One made-up day. Every person, address, message and number here is invented.
 * It is written at 5:02 PM on Monday, March 15, 2027. What Ben does after that is
 * here too, for the check later that evening and the run the next day.
 */
export const NOW = '2027-03-15T21:02:00Z';
export const EVENING = '2027-03-15T22:40:00Z', NEXT_DAY = '2027-03-16T21:02:00Z';
export const LATE = '2027-03-15T23:30:00Z'; // an update with nothing new to say
export const HS = 'ben@heartspring.example';
export const BD = 'ben@biodynamics.example';
export const ME = 'ben.sample@gmail.com';

// New York clock changes on March 14, 2027.
const at = s => Date.parse(`${s}:00${s < '2027-03-14' ? '-05:00' : '-04:00'}`);

const LENA = 'Lena Ortiz <lena@covercrop.example>';
const MARTIN = 'Martin Hale <martin@biodynamics.example>', JOAN = 'Joan Reyes <joan@biodynamics.example>';
const PRIYA = 'Priya Nair <priya@biodynamics.example>', TOMAS = 'Tomas Berg <tomas@biodynamics.example>';
const BOARD = [MARTIN, JOAN, PRIYA, TOMAS, `Ben <${BD}>`].join(', ');
const SHEET = 'https://docs.google.com/spreadsheets/d/1MadeUpSeedFundBudget00/edit';

const thread = (id, box, subject, list, labels = []) => list.map(([when, from, body, extra = {}], i) => ({
  id: `${id}-${i + 1}`, threadId: id, box, from: from === 'me' ? `Ben <${box}>` : from, to: extra.to || (from === 'me' ? list.find(x => x[1] !== 'me')?.[1] || 'office@county.example' : box),
  subject: i ? `Re: ${subject}` : subject, body, html: extra.html, attached: extra.attached, at: at(when), labels: from === 'me' ? ['SENT'] : ['INBOX', ...labels], replyTo: i ? `${id}-${i}` : ''
}));

export const mail = [
  ...thread('plastic', HS, 'Greenhouse plastic', [
    ['2027-03-04T09:20', 'me', 'Hi Lena, both hoop houses tore in February. What would new plastic cost?'],
    ['2027-03-08T08:15', LENA, 'Happy to help. Are both houses 30 by 72?'],
    ['2027-03-08T12:40', 'me', 'Yes, both are 30 by 72.'],
    ['2027-03-08T13:05', LENA, 'Thanks, will price it.'],
    ['2027-03-09T07:50', 'me', 'Thank you!'],
    ['2027-03-10T10:30', LENA, 'Quote coming Friday.'],
    ['2027-03-10T18:10', 'me', 'Friday is fine.'],
    ['2027-03-11T09:00', LENA, 'Still on track.'],
    ['2027-03-12T14:10', LENA, 'Here is the quote: $2,340 for the 4-year plastic, or $1,450 for the 1-year. Do you want the 4-year plastic or the 1-year? Can you confirm by noon Tuesday so I can hold the price? My number is (207) 555-0142.', { attached: ['Greenhouse quote.pdf'] }],
    ['2027-03-15T17:30', 'me', 'The 4-year plastic, please, at $2,340.']
  ]),
  ...thread('lab', HS, 'Hello from Heart Spring', [['2027-03-15T18:05', 'me', 'Thank you for the quick work. I will call you this week.', { to: 'Nadia Frost <nadia@soillab.example>' }]]),
  ...thread('fund', BD, 'Seed fund for next year', [
    ['2027-03-09T09:00', MARTIN, 'I would like us to move $12,000 left from last year into the seed fund. The board votes Thursday.', { to: BOARD }],
    ['2027-03-09T20:10', PRIYA, 'Will read tonight.', { to: BOARD }],
    ['2027-03-10T08:20', JOAN, 'I am for this. It is what the money was meant for.', { to: BOARD }],
    ['2027-03-10T12:00', 'me', 'Is there a grant rule that limits this?', { to: BOARD }],
    ['2027-03-10T15:30', MARTIN, 'Does Thursday at 7 work for the call?', { to: BOARD }],
    ['2027-03-11T09:10', TOMAS, 'Before I decide, what is the balance of the fund now?', { to: BOARD }],
    ['2027-03-11T10:00', JOAN, 'Thursday works.', { to: BOARD }],
    ['2027-03-12T09:30', PRIYA, 'I am for it if we get a yearly report. Thursday works.', { to: BOARD }],
    ['2027-03-12T10:15', 'me', 'Thursday at 7 works.', { to: BOARD }],
    ['2027-03-12T11:00', MARTIN, 'Call is set.', { to: BOARD }],
    ['2027-03-15T10:42', MARTIN, 'Here is the budget. Ben, which grant rule did you mean? Any concerns to me by 6 on Wednesday, please. The call will now run until 8:30.', { to: BOARD, html: `<p>Here is the budget: <a href="${SHEET}">Seed fund budget</a>. Ben, which grant rule did you mean? Any concerns to me by 6 on Wednesday, please. The call will now run until 8:30.</p>` }],
    ['2027-03-15T18:20', MARTIN, 'Found it: the grant caps transfers at $10,000. Can you live with $10,000?', { to: BOARD }]
  ]),
  ...thread('grant', HS, 'County soil grant application', [['2027-03-02T16:00', 'me', 'Our application is attached. I understand we will hear by March 31.', { to: 'office@county.example' }]]),
  ...thread('notes', BD, 'Field notes for the spring issue', [['2027-03-11T14:20', 'Coral Dean <office@biodynamics.example>', 'Could you look over the field notes when you have a moment?']]),
  ...thread('soil', HS, 'Soil test results', [['2027-03-13T11:00', 'Nadia Frost <nadia@soillab.example>', 'Your results are ready. Do you want the lime rate worked out as well?', { html: '<p>Your <a href="https://drive.google.com/file/d/1MadeUpSoilResults2027/view">soil results</a> are ready. Do you want the lime rate worked out as well?</p><p><a href="https://soillab.example/">Soil Lab</a> <a href="https://soillab.example/unsubscribe?u=1">Unsubscribe</a></p>' }]]),
  ...thread('potato', HS, 'Your seed potatoes have shipped', [['2027-03-15T08:00', 'Hillside Seed <orders@hillside.example>', 'Your order is on its way and should arrive Thursday. Follow it at https://hillside.example/track/1042']], ['CATEGORY_UPDATES']),
  ...thread('promo', HS, 'Spring sale on pots', [['2027-03-15T07:00', 'Pot Barn <news@potbarn.example>', '20% off everything.']], ['CATEGORY_PROMOTIONS']),
  ...thread('tables', HS, 'Tables for the plant sale', [['2027-03-13T10:00', 'Wes Cole <wes@tables.example>', 'How many tables do you need?'], ['2027-03-15T09:30', 'me', 'Six tables, please.']]),
  ...thread('photos', ME, 'Photos from the barn raising', [['2027-03-14T19:00', 'June Alder <june@family.example>', 'Here are the photos: https://photos.app.goo.gl/MadeUpBarn . Which one should I frame for you?']])
];

const text = (id, chat, name, when, words, mine = false) => ({
  id, chat_id: chat, chat_name: '', handle: mine ? '' : chat, sender_name: mine ? '' : name, is_from_me: mine, date: new Date(at(when)).toISOString(), text: words
});
/** Sent after the briefing was written. */
const laterTexts = [
  text(8, '+15550100002', '', '2027-03-15T17:25', 'Yes, going with the 4-year.', true),
  text(9, '+15550100003', '', '2027-03-15T17:40', '5 pounds, please.', true)
];
export const texts = {
  exportedAt: new Date(at('2027-03-15T16:40')).toISOString(),
  messages: [
    text(1, '+15550100001', 'Dana Whit', '2027-03-14T10:00', 'How many chairs can you bring to the supper?'),
    text(2, '+15550100001', '', '2027-03-14T17:30', 'I can bring 20.', true),
    text(3, '+15550100002', 'Rosa Lind', '2027-03-15T13:05', 'Both ends tore again. Can we settle the plastic on the call? I want the 4-year.'),
    text(4, '+15550100001', 'Dana Whit', '2027-03-15T13:15', 'Grange hall is booked for 5 on the 27th! I will send a headcount Friday.'),
    text(5, '+15550100003', 'Elise Moor', '2027-03-15T14:30', 'I am at the feed store Tuesday. How much clover seed do you want?'),
    text(6, '+15550100004', 'Ari Stone', '2027-03-15T15:10', 'Dinner Wednesday or Thursday?'),
    text(7, '22395', '22395', '2027-03-15T09:00', 'Your code is 000000')
  ]
};

export const eveningTexts = { exportedAt: new Date(at('2027-03-15T18:30')).toISOString(), messages: [...texts.messages, ...laterTexts] };

const guest = (email, displayName, responseStatus = 'accepted') => ({ email, displayName, responseStatus });
const event = (id, summary, start, end, more = {}) => ({
  id, summary, status: 'confirmed', htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
  start: start.includes('T') ? { dateTime: `${start}:00-04:00` } : { date: start }, end: end.includes('T') ? { dateTime: `${end}:00-04:00` } : { date: end }, ...more
});
export const calendars = {
  [HS]: [event('plan', 'Greenhouse planning call', '2027-03-16T09:00', '2027-03-16T10:00', { location: 'https://meet.google.com/abc', attendees: [guest(HS), guest('rosa@farm.example', 'Rosa Lind'), guest('tim@farm.example', 'Tim Voss')] })],
  [BD]: [event('board', 'Board call and seed fund vote', '2027-03-18T19:00', '2027-03-18T20:00', { attendees: [guest(BD), guest('martin@biodynamics.example'), guest('joan@biodynamics.example'), guest('priya@biodynamics.example'), guest('tomas@biodynamics.example')] })],
  [ME]: [
    event('seed', 'Pick up seed order', '2027-03-16T15:30', '2027-03-16T16:00', { location: 'Route 9 feed store' }),
    event('supper', 'Supper planning', '2027-03-18T19:00', '2027-03-18T19:30', { attendees: [guest(ME, '', 'needsAction'), guest('dana@supper.example', 'Dana Whit')] }),
    event('talk', 'Pruning webinar', '2027-03-19T12:00', '2027-03-19T13:00', { attendees: [guest(ME, '', 'declined')] }),
    event('market', 'Winter market', '2027-03-20T08:00', '2027-03-20T12:00', { location: 'Town hall' })
  ]
};

/** By then he has moved the end of the board call and said yes to the supper. */
export const laterCalendars = {
  ...calendars,
  [BD]: calendars[BD].map(e => ({ ...e, end: { dateTime: '2027-03-18T20:30:00-04:00' } })),
  [ME]: calendars[ME].map(e => e.id === 'supper' ? { ...e, attendees: [guest(ME, '', 'accepted'), ...e.attendees.slice(1)] } : e)
};

/** Yesterday's memory: one text to-do he has since answered, and one old email he has not. */
export const state = {
  conversations: {}, storylines: {
    'greenhouse-plastic': { id: 'greenhouse-plastic', title: 'Greenhouse plastic order', status: 'action_required', memory: 'Lena quotes Friday.', lastBriefedAt: '2027-03-14T21:00:00Z', conversationKeys: ['<plastic-1@mail.example>'], actions: [{ id: 'answer-lena', text: 'Tell Lena yes or no on the quote' }] }
  },
  openTasks: [
    { id: 'todo-imsg-+15550100001', conversationKey: 'imsg:+15550100001', text: 'Reply to iMessage from Dana Whit', context: 'How many chairs can you bring to the supper?', origin: 'imessage', askedAt: '2027-03-14T14:00:00Z', addedAt: '2027-03-14T21:00:00Z', status: 'open', priority: 'medium' },
    { id: 'todo-tables', conversationKey: '<tables-1@mail.example>', text: 'Follow up: Tables for the plant sale', subject: 'Tables for the plant sale', askedBy: 'wes@tables.example', askedAt: '2027-03-13T15:00:00Z', addedAt: '2027-03-13T21:00:00Z', account: HS, status: 'open', priority: 'medium', origin: 'email' },
    { id: 'todo-old', conversationKey: '<fence@mail.example>', text: 'Follow up: Fence estimate', subject: 'Fence estimate', askedBy: 'gus@fences.example', askedAt: '2027-02-20T15:00:00Z', addedAt: '2027-02-20T22:00:00Z', account: HS, status: 'open', priority: 'medium', origin: 'email' }
  ],
  recentRuns: [{ completedAt: '2027-03-14T21:10:00Z' }]
};

/** What the analysis step would write. `ref` finds a message's short name by its words. */
export function brief(ref) {
  const quote = ref('Here is the quote'), rosa = ref('Both ends tore'), budget = ref('Here is the budget');
  const plan = ref('Greenhouse planning call'), board = ref('Board call and seed'), hall = ref('Grange hall'), seed = ref('Pick up seed'), invite = ref('Supper planning');
  return {
    bottomLine: 'Say yes or no on the greenhouse plastic by noon tomorrow. Martin needs your grant rule answer by Wednesday evening.',
    keyPoints: ['Lena holds the $2,340 price until noon Tuesday.', 'Board votes on the seed fund Thursday at 7 PM.'],
    items: [
      {
        id: 'greenhouse-plastic', title: 'Greenhouse plastic order', account: HS, priority: 5, status: 'action_required', dueAt: '2027-03-16T12:00', due: 'noon Tuesday',
        background: 'The plastic on both hoop houses tore in February.', development: 'Lena quoted $2,340 for the 4-year plastic, held until noon tomorrow. Rosa wants to go with it.',
        assessment: 'The 4-year costs less per year than the 1-year. Your 9 AM call with Rosa is the time to settle it.', sure: 'Fairly sure. Lena put both prices in writing.',
        action: 'Tell Lena yes or no on the quote',
        actionKit: { kind: 'call', phone: { name: 'Lena', number: '(207) 555-0142' }, facts: [{ label: '4-year', value: '$2,340' }, { label: '1-year', value: '$1,450' }], checklist: ['Which plastic, 4-year or 1-year', 'When it can be delivered'] },
        conversationKeys: ['<plastic-1@mail.example>'], sources: { development: [quote, rosa], assessment: [plan] },
        steps: [
          { id: 'choose-plastic', text: 'Choose 4-year or 1-year plastic with Rosa', dueAt: '2027-03-16T09:00', from: rosa, doneWhen: [{ to: rosa, about: ['4-year', '1-year'] }] },
          { id: 'answer-lena', text: 'Tell Lena yes or no on the quote', from: quote, byReply: true,
            reply: { to: quote, text: 'Hi Lena,\n\nWe would like the [4-year or 1-year] plastic, please, at the price you quoted. When can you deliver it?\n\nThank you,\nBen' } }
        ],
        questions: [
          { text: 'Do you want the 4-year plastic or the 1-year?', from: quote }, { text: 'Can you confirm by noon Tuesday so I can hold the price?', from: quote },
          { text: 'Can we settle the plastic on the call?', from: rosa }, { text: 'Are both houses 30 by 72?', from: ref('Are both houses'), answered: ref('Yes, both are 30') }
        ],
        trail: [
          { from: ref('What would new plastic'), text: 'asked Lena for a price.' }, { from: ref('Are both houses'), text: 'asked for the sizes, and you answered that day.' },
          { from: quote, text: 'sent the quote: $2,340, held until noon Tuesday.' }, { from: rosa, text: 'said both ends tore again and wants the 4-year.' }, { from: plan, text: 'with Rosa and Tim.' }
        ],
        memory: 'Lena holds $2,340 until noon Mar 16. Decide on the 9 AM call with Rosa.'
      },
      {
        id: 'seed-fund', title: 'Board vote on the seed fund', account: BD, priority: 4, status: 'action_required', dueAt: '2027-03-17T18:00', due: '6 PM Wednesday',
        background: 'Martin wants to move $12,000 left from last year into the seed fund. The board votes Thursday at 7 PM.', development: 'Martin shared the budget this morning and asked which grant rule you meant.',
        assessment: 'Likely to pass. Your grant rule question is the only open objection.', sure: 'Fairly sure. Tomas has not said yes or no.', action: 'Tell Martin which grant rule you meant',
        actionKit: { kind: 'calendar_change', label: 'Fix the call time', event: { title: 'Board call and seed fund vote', start: '2027-03-18T19:00:00-04:00' }, change: { end: '2027-03-18T20:30:00-04:00' } }, conversationKeys: ['<fund-1@mail.example>'],
        sources: { background: [board], development: [budget] }, steps: [{ id: 'grant-rule', text: 'Tell Martin which grant rule you meant', from: budget, byReply: true, links: [ref('Seed fund budget')] }, { id: 'call-end', text: 'Make the call end at 8:30 in your calendar', from: budget, doneWhen: [{ calendar: 'changed' }] }],
        questions: [{ text: 'Ben, which grant rule did you mean?', from: budget }, { text: 'Any concerns to me by 6 on Wednesday, please.', from: budget }, { text: 'Does Thursday at 7 work for the call?', from: ref('Does Thursday at 7'), answered: ref('Thursday at 7 works') }],
        people: [
          { name: 'Martin', view: 'for it, at $12,000.', from: ref('move $12,000') }, { name: 'Joan', view: 'for it.', from: ref('I am for this') },
          { name: 'Priya', view: 'for it, with a yearly report.', from: ref('for it if we get') }, { name: 'Tomas', view: 'undecided. Asked for the balance first.', from: ref('Before I decide') }, { name: 'You', view: 'asked about a grant rule.', from: ref('Is there a grant rule') }
        ],
        trail: [
          { from: ref('move $12,000'), text: 'proposed moving $12,000.' }, { from: ref('Is there a grant rule'), text: 'asked if a grant rule limits it.' }, { from: ref('Before I decide'), text: 'asked for the fund’s balance.' },
          { from: budget, text: 'shared the budget and asked you about the rule.' }, { from: board, text: 'with all five of you.' }
        ],
        memory: 'Board votes Mar 18, 7 PM. Martin waits on the grant rule.'
      },
      {
        id: 'community-supper', title: 'Community supper', account: ME, priority: 2, status: 'monitoring', due: 'Saturday, March 27', background: 'Dana is organizing the spring supper. You offered 20 chairs.',
        development: 'The grange hall is booked for 5 PM. Dana will send a headcount Friday.', assessment: 'On track. Nothing for you to do until the headcount comes.', sure: 'Very sure.', sources: { development: [hall] },
        actionKit: { kind: 'calendar_add', event: { title: 'Community supper', start: '2027-03-27T17:00:00-04:00', end: '2027-03-27T19:00:00-04:00', location: 'Grange hall' } }, memory: 'Headcount due Mar 19.'
      },
      {
        id: 'county-grant', title: 'County soil grant', account: HS, priority: 2, status: 'awaiting_reply', due: 'Answer due by March 31', development: 'No word in 13 days.', assessment: 'Normal so far. Worth a call only if March 31 passes.',
        conversationKeys: ['<grant-1@mail.example>'], memory: 'Applied Mar 2. Answer by Mar 31.'
      }
    ],
    otherActions: [
      { id: 'clover', text: 'Tell Elise how much clover seed', from: ref('How much clover'), task: ref('Reply to iMessage from Elise'), dueAt: '2027-03-16T15:30' },
      { id: 'ari-dinner', text: 'Pick a night for dinner with Ari', from: ref('Dinner Wednesday'), task: ref('Reply to iMessage from Ari'), dueAt: '2027-03-17' },
      { id: 'supper-invite', text: 'Answer Dana’s invite for Thursday', from: invite, dueAt: '2027-03-17', account: ME, doneWhen: [{ calendar: 'answered', event: invite }] },
      { id: 'lime', text: 'Settle the lime rate with Nadia', from: ref('Your results are ready'), doneWhen: [{ to: ref('Your results are ready'), about: ['lime'] }] }
    ],
    setAside: [{ ref: hall, why: 'Dana was sharing news, not asking.' }],
    eventNotes: [{ event: plan, note: 'Settle the plastic here. Lena’s price runs out two hours after you hang up.' }, { event: seed, note: 'Elise asked how much clover seed you want. Answer before you go.' }],
    otherDevelopments: [{ text: 'Seed potatoes shipped and should arrive Thursday.', account: HS, conversationKeys: ['<potato-1@mail.example>'], actionKit: { kind: 'link', label: 'Follow the parcel', link: { label: 'Open the tracking page', url: 'https://hillside.example/track/1042' } } }],
    projects: [{
      id: 'greenhouse', name: 'Greenhouse', why: 'Lena’s quote, Rosa’s text and the planning call are all about getting new plastic on both hoop houses.',
      parts: ['greenhouse-plastic', plan], stands: 'Both hoop houses need new plastic. Lena’s quote is in: $2,340 for the 4-year, held until noon on Mar 16. Nothing is ordered yet.', sources: [quote, rosa],
      waiting: [], dates: [{ date: '2027-03-16T12:00', what: 'Lena’s price runs out', from: quote }]
    }],
    routineTraffic: { count: 12, note: 'Newsletters, receipts and ads.' }
  };
}

/** What the analysis step would write for the update that evening: only what is different. */
export function updateBrief(ref) {
  const cap = ref('grant caps transfers');
  return {
    bottomLine: 'The plastic is settled. Martin asks if you can live with $10,000 for the seed fund; the board votes Thursday.',
    items: [{
      id: 'seed-fund', title: 'Board vote on the seed fund', account: BD, priority: 4, status: 'action_required', dueAt: '2027-03-17T18:00', due: '6 PM Wednesday',
      background: 'The board votes Thursday at 7 PM.', development: 'Martin found the rule: the grant caps transfers at $10,000. He asks if you accept that.',
      assessment: 'This answers your question. The motion now has to drop from $12,000.', action: 'Tell Martin if $10,000 is fine', sources: { development: [cap] },
      conversationKeys: ['<fund-1@mail.example>'], steps: [{ id: 'accept-cap', text: 'Tell Martin if $10,000 is fine', from: cap, byReply: true }],
      questions: [{ text: 'Can you live with $10,000?', from: cap }], memory: 'Grant caps transfers at $10,000. Martin waits on Ben. Vote Mar 18, 7 PM.'
    }],
    drop: ['clover']
  };
}
