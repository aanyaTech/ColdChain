import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Inline,
  Link,
  Lozenge,
  LoadingButton,
  Text,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const decisionAppearance = {
  RELEASE: 'success',
  PRIORITY_DELIVERY: 'warning',
  QUARANTINE: 'danger',
};

const App = () => {
  const context = useProductContext();
  const [decision, setDecision] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const issueKey = context?.extension?.issue?.key;
    if (!issueKey) return;

    invoke('getColdChainDecision', { issueKey })
      .then(setDecision)
      .catch(() => setDecision({ found: false, error: 'Unable to load the decision.' }))
      .finally(() => setLoading(false));
  }, [context?.extension?.issue?.key]);

  if (loading) return <LoadingButton isLoading>Loading decision</LoadingButton>;

  if (!decision?.found) {
    return <Text>{decision?.error || 'No ColdChain Guard decision has been logged.'}</Text>;
  }

  return (
    <Inline space="space.200" alignBlock="start">
      <Lozenge appearance={decisionAppearance[decision.decision] || 'neutral'}>
        {decision.decision}
      </Lozenge>
      <Text>
        <Text weight="bold">Rule:</Text> {decision.rule}
      </Text>
      {decision.sourceUrl ? (
        <Link href={decision.sourceUrl} openNewTab>
          Source SOP
        </Link>
      ) : (
        <Text>Source SOP: unavailable</Text>
      )}
    </Inline>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
