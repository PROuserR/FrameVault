/**
 * Async loader for Motion domAnimation feature bundle so root pages can wrap
 * `<LazyMotion features={loadMotionFeatures} strict>` without blocking initial paint.
 */
export const loadMotionFeatures = () =>
  import('motion/react').then((mod) => mod.domAnimation);
