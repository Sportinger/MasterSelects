[Back to Nodes](./Node-Workspace.md)

# Nodes and the AI agent

Ask the agent in the chat for a look, and watch it build the graph. Or add an **AI Node** and describe what it should do with the picture.

## Let the agent build a graph

Select a clip and tell the chat what you want, for example: "Give this clip a soft glow and make the colours drift slowly."

- The Nodes tab comes to the front and shows the clip.
- Cards and cables appear one after another. Each one is a step you can undo.
- The view follows the work. Scroll or drag, and it is yours again.
- When the agent is done, the groups it worked in close.

Stop the agent and it makes no more changes. What is already there stays, and you can undo it.

## Make your own AI Node

An AI Node changes the picture with a small program that the AI writes for you. You need to be signed in and have AI credits or a plan.

1. Right-click the canvas and choose **Nodes → Inputs → AI**.
2. Describe the effect in its inspector and choose **Send**.
3. The answer is either a question or plan, or a finished node. Keep writing to change it.

The AI can give the node settings. They appear under **Parameters**; numbers and colours can have keyframes.

**React to sound:** select the Source card. In the inspector, click **AI** beside an audio output such as loudness, beats or frequency bands. You get an AI Node that is already connected to it.

## Limits

- **AI Nodes show in the preview but not in the export.**
- If a source cannot be read as pixels, the node lets the picture through unchanged.
- Removing the code of a node also removes its settings and their keyframes.

## Technical details

[AI Node runtime and agent editing](./Node-AI-Internals.md) · [Node Catalog for agents](./Node-Catalog.md)
