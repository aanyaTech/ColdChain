[1mdiff --git a/manifest.yml b/manifest.yml[m
[1mindex d0cbde8..6c3799d 100644[m
[1m--- a/manifest.yml[m
[1m+++ b/manifest.yml[m
[36m@@ -67,17 +67,41 @@[m [mmodules:[m
       handler: index.evaluateExcursion[m
     - key: logDecisionFunc[m
       handler: index.logDecision[m
[32m+[m[32m    - key: incidentCreatedFunc[m
[32m+[m[32m      handler: index.onIncidentCreated[m
[32m+[m[32m    - key: panelResolver[m
[32m+[m[32m      handler: resolvers/issuePanel.handler[m
[32m+[m[32m  trigger:[m
[32m+[m[32m    - key: incident-trigger[m
[32m+[m[32m      function: incidentCreatedFunc[m
[32m+[m[32m      events:[m
[32m+[m[32m        - avi:jira:created:issue[m
[32m+[m[32m        - avi:jira:updated:issue[m
[32m+[m[32m      filter:[m
[32m+[m[32m        ignoreSelf: true[m
[32m+[m[32m        expression: event.issue.fields?.project?.name == 'Cold Chain Incidents' &&[m
[32m+[m[32m          (event.issue.fields?.issuetype?.name == 'Incident' || event.issue.fields?.issuetype?.name == 'Cold Chain Incident')[m
[32m+[m[32m        onError: RECEIVE_AND_LOG[m
[32m+[m[32m  jira:issuePanel:[m
[32m+[m[32m    - key: coldchain-guard-panel[m
[32m+[m[32m      resource: ccg-panel-ui[m
[32m+[m[32m      resolver:[m
[32m+[m[32m        function: panelResolver[m
[32m+[m[32m      render: native[m
[32m+[m[32m      title: ColdChain Guard Decision[m
[32m+[m[32m      icon: https://developer.atlassian.com/platform/forge/images/icons/issue-panel-icon.svg[m
 resources:[m
   - key: prompts[m
     path: prompts[m
[32m+[m[32m  - key: ccg-panel-ui[m
[32m+[m[32m    path: src/frontend/index.jsx[m
 permissions:[m
   scopes:[m
     - read:jira-work[m
     - write:jira-work[m
     - read:page:confluence[m
[31m-    - search:confluence[m
     - storage:app[m
 app:[m
   runtime:[m
[31m-    name: nodejs22.x[m
[31m-  id: ari:cloud:ecosystem::app/beae426c-8c8e-44a3-96cc-b41ec454784c[m
[32m+[m[32m    name: nodejs26.x[m
[32m+[m[32m  id: ari:cloud:ecosystem::app/b2e1af04-008e-476c-9544-754f6f5d5389[m
