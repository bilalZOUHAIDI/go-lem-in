import basicOut from '../../../examples/01_basic.out?raw';
import cyclesOut from '../../../examples/02_cycles_deadends.out?raw';
import diamondOut from '../../../examples/03_diamond_suurballe.out?raw';
import largeOut from '../../../examples/04_large_500_ants.out?raw';

export interface LemInExample {
  id: string;
  name: string;
  subtitle: string;
  content: string;
}

export const LEMIN_EXAMPLES: LemInExample[] = [
  {
    id: 'basic',
    name: '01 · Basic Pipeline',
    subtitle: '4 ants · 6 rooms · 1 dead-end · turn pipelining',
    content: basicOut,
  },
  {
    id: 'cycles',
    name: '02 · Cycles & Dead Ends',
    subtitle: '12 ants · 13 rooms · cycles & pruned loop',
    content: cyclesOut,
  },
  {
    id: 'diamond',
    name: '03 · Suurballe Diamond',
    subtitle: '16 ants · 8 rooms · 3 disjoint corridors',
    content: diamondOut,
  },
  {
    id: 'large-500',
    name: '04 · 500-Ant Benchmark',
    subtitle: '500 ants · 222 rooms · 5 lanes + 20 dead-ends',
    content: largeOut,
  },
];
