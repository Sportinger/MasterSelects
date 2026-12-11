import type { ColorNode } from '../../types/colorCorrection';
import type { NodeGraphPort } from '../../types/nodeGraph';
import { msg } from '../../i18n';

export function colorPortSignal(portId: string): 'texture' | 'mask' {
  return portId.startsWith('key-') ? 'mask' : 'texture';
}

export function colorNodePorts(node: ColorNode): { inputs: NodeGraphPort[]; outputs: NodeGraphPort[] } {
  const textureInput = (id = 'in', label: string = msg('Image')): NodeGraphPort => ({
    id, label, type: 'texture', direction: 'input',
  });
  const textureOutput = (id = 'out', label: string = msg('Image')): NodeGraphPort => ({
    id, label, type: 'texture', direction: 'output',
  });
  const keyInput = (id = 'key-in', label: string = msg('Key')): NodeGraphPort => ({
    id, label, type: 'mask', direction: 'input',
  });
  const keyOutput = (id = 'key-out', label: string = msg('Key')): NodeGraphPort => ({
    id, label, type: 'mask', direction: 'output',
  });

  switch (node.type) {
    case 'input':
    case 'source':
      return { inputs: [], outputs: [textureOutput()] };
    case 'output':
      return { inputs: [textureInput()], outputs: [] };
    case 'alpha-output':
      return { inputs: [keyInput()], outputs: [] };
    case 'key-mixer':
      return {
        inputs: [keyInput('key-in', msg('Key 1')), keyInput('key-in-2', msg('Key 2'))],
        outputs: [keyOutput()],
      };
    case 'parallel-mixer':
    case 'layer-mixer':
      return {
        inputs: [textureInput('in', msg('Image 1')), textureInput('in-2', msg('Image 2'))],
        outputs: [textureOutput()],
      };
    case 'splitter':
      return {
        inputs: [textureInput()],
        outputs: [
          textureOutput('red-out', msg('Red')),
          textureOutput('green-out', msg('Green')),
          textureOutput('blue-out', msg('Blue')),
        ],
      };
    case 'combiner':
      return {
        inputs: [
          textureInput('red-in', msg('Red')),
          textureInput('green-in', msg('Green')),
          textureInput('blue-in', msg('Blue')),
        ],
        outputs: [textureOutput()],
      };
    default:
      return {
        inputs: [textureInput(), keyInput()],
        outputs: [textureOutput(), keyOutput()],
      };
  }
}
