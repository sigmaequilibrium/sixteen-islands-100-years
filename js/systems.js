'use strict';

/*
 * The sixteen systems and the words the page uses for them.
 *
 * To change a system, edit its entry here. `assumptions` holds seven numbers
 * from 0 to 10, in the order of ASSUMPTIONS. `about` is one neutral sentence.
 */
const Systems = (() => {
  const ASSUMPTIONS = [
    { name: 'Growth drive', effect: 'Raises wealth. Wears down nature and deepens crashes.' },
    { name: 'Sharing', effect: 'Raises equality. Booms widen the gap less.' },
    { name: 'Liberty', effect: 'Raises freedom.' },
    { name: 'Limits on power', effect: 'Holds down concentrated power, which costs wealth, equality, freedom and stability.' },
    { name: 'Learning', effect: 'Raises wealth and helps nature a little. Softens crashes, pandemics and war threats.' },
    { name: 'Crisis teamwork', effect: 'Raises stability and softens most crises.' },
    { name: 'Care for nature', effect: 'Restores nature and softens droughts.' },
  ];

  const MEASURES = [
    { key: 'wealth', name: 'Wealth' },
    { key: 'equality', name: 'Equality' },
    { key: 'freedom', name: 'Freedom' },
    { key: 'stability', name: 'Stability' },
    { key: 'nature', name: 'Nature' },
  ];

  const EVENTS = {
    crash: 'financial crash',
    pandemic: 'pandemic',
    drought: 'long drought',
    war: 'war threat',
    scandal: 'corruption scandal',
    boom: 'technology boom',
  };

  const SYSTEMS = [
    {
      name: 'Free-market capitalism',
      assumptions: [8, 3, 8, 6, 7, 5, 3],
      about: 'Private owners run most of the economy, and prices in open markets decide what is made.',
    },
    {
      name: 'Social democracy',
      assumptions: [7, 7, 8, 8, 7, 7, 6],
      about: 'Most firms are private, and taxes pay for public services and a broad safety net.',
    },
    {
      name: 'Democratic socialism',
      assumptions: [5, 8, 7, 7, 6, 6, 6],
      about: 'An elected government, workers and communities own or direct much of the economy.',
    },
    {
      name: 'Soviet-style communism',
      assumptions: [5, 7, 1, 1, 2, 7, 2],
      about: 'One party controls the state, and central planners run most production.',
      record: 'Soviet records list about 800,000 executions from 1921 to 1953. About 1.5 to 1.7 million people died in the Gulag camps. At least 5.5 million died in the famine of 1932 and 1933.',
    },
    {
      name: 'State capitalism',
      assumptions: [8, 4, 2, 2, 6, 8, 3],
      about: 'The state owns or steers the largest companies, which still buy and sell in markets.',
    },
    {
      name: 'Fascism',
      assumptions: [5, 1, 0, 0, 2, 7, 2],
      about: 'One leader and one party rule in the name of the nation and ban all opposition.',
      record: 'Fascist regimes killed millions of people. Nazi Germany, its allies and its collaborators murdered six million Jews and millions of other people.',
    },
    {
      name: 'Libertarianism',
      assumptions: [8, 2, 9, 6, 7, 3, 2],
      about: 'A small state protects people and property, and leaves most other choices to individuals.',
    },
    {
      name: 'Anarcho-capitalism',
      assumptions: [7, 1, 7, 2, 6, 1, 1],
      about: 'There is no state, and private firms and contracts provide everything, courts and defence included.',
    },
    {
      name: 'Social anarchism',
      assumptions: [4, 8, 8, 6, 5, 2, 7],
      about: 'There is no state, and self-governing communities share resources and decide things together.',
    },
    {
      name: 'Communist ideal',
      note: 'theory, never reached',
      assumptions: [5, 10, 8, 5, 4, 4, 7],
      about: 'In theory, and never yet in practice, a society without classes or a state shares what it has according to need.',
    },
    {
      name: 'Trialism',
      assumptions: [6, 6, 8, 8, 9, 4, 6],
      about: 'Every law is an experiment that expires unless it works.',
    },
    {
      name: 'Commonwealth Model',
      assumptions: [7, 7, 8, 8, 6, 5, 8],
      about: 'Markets are combined with worker shares and a dividend from land and resources.',
    },
    {
      name: 'The Archipelago',
      assumptions: [7, 5, 9, 6, 8, 3, 5],
      about: 'People choose their government the way they would choose a membership.',
    },
    {
      name: 'The Relay',
      assumptions: [6, 6, 7, 7, 6, 5, 8],
      about: 'Under-35s run climate and long-term debt, ages 35 to 60 the economy, and over-60s the courts and constitution, and any two can block the third.',
      risk: 'Deadlock. Any two age groups can block the third, so an urgent decision can stall for years.',
    },
    {
      name: 'The Mortal State',
      assumptions: [6, 6, 7, 8, 8, 3, 5],
      about: 'Every company, ministry and party is wound up at 40, and its assets are split between its people and new founders.',
      risk: 'Lost know-how. What works is wound up on schedule along with what does not, and long projects are cut short.',
    },
    {
      name: 'The Two-Coin Republic',
      assumptions: [5, 7, 7, 6, 6, 6, 6],
      about: 'Market coins buy goods, and care coins, earned by raising children, nursing or volunteering, are the only way to fund a campaign or run for office.',
      risk: 'Exclusion. People who cannot earn care coins are shut out of politics, and someone has to decide what counts as care.',
    },
  ];

  return { ASSUMPTIONS, MEASURES, EVENTS, SYSTEMS };
})();

if (typeof module === 'object') module.exports = Systems;
