// AI Tool Policy Types

export type RiskLevel = 'low' | 'medium' | 'high';
/** `agentAccess` is the in-page agent door (`window.masterselects.agent`); its surface is decided in agentAccessPolicy.ts. */
export type CallerContext = 'chat' | 'devBridge' | 'console' | 'internal' | 'kernel' | 'agentAccess' | 'agentRelay';
export type AIToolExecutionMode = 'normal' | 'plan' | 'read-only';

export interface ToolAccessOptions {
  executionMode?: AIToolExecutionMode;
}

export interface ToolPolicyEntry {
  readOnly: boolean;
  riskLevel: RiskLevel;
  requiresConfirmation: boolean;
  sensitiveDataAccess: boolean;
  localFileAccess: boolean;
  allowedCallers: CallerContext[];
}
