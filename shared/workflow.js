// The studio's usual workflow, used by both the Worker and the browser.
export const STAGES = [
  { id: 'idea', name: 'Idea' },
  { id: 'input', name: 'Input' },
  { id: 'concept', name: 'Concept' },
  { id: 'build', name: 'Build' },
  { id: 'revisions', name: 'Revisions' },
  { id: 'final', name: 'Final output' },
  { id: 'delivery', name: 'Delivery' },
];
export const BUILD_STEPS = [
  { id: 'domain', name: 'Domain' },
  { id: 'hosting', name: 'Hosting' },
  { id: 'design', name: 'Design' },
  { id: 'backend', name: 'Backend' },
  { id: 'test', name: 'Test' },
];
export const DONE = 'done'; // every stage finished

/** Position in the workflow: 0 to 6 for a stage, 7 when delivered. */
export const stageIndex = (stage) => {
  if (stage === DONE) return STAGES.length;
  return Math.max(0, STAGES.findIndex((s) => s.id === stage));
};
export const stageName = (stage) => STAGES[stageIndex(stage)]?.name || 'Delivered';
