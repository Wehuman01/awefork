import { type App, type Component, createRenderer, nextTick } from "vue";

export interface HostNode {
  type: string;
  text: string;
  props: Record<string, unknown>;
  children: HostNode[];
  parent: HostNode | null;
  addEventListener: () => void;
  removeEventListener: () => void;
}

function hostNode(type: string, text = ""): HostNode {
  return {
    type,
    text,
    props: {},
    children: [],
    parent: null,
    addEventListener() {},
    removeEventListener() {},
  };
}

function flatten(node: HostNode): HostNode[] {
  return [node, ...node.children.flatMap(flatten)];
}

function textOf(node: HostNode): string {
  return node.text + node.children.map(textOf).join("");
}

/** Minimal Vue host for component-level tests without a browser DOM. */
export async function mountVueForTest(component: Component, props: Record<string, unknown> = {}) {
  const body = hostNode("body");
  const root = hostNode("root");
  const detach = (node: HostNode | null) => {
    if (!node?.parent) return;
    const index = node.parent.children.indexOf(node);
    if (index !== -1) node.parent.children.splice(index, 1);
    node.parent = null;
  };
  const insert = (node: HostNode, parent: HostNode, anchor: HostNode | null) => {
    detach(node);
    node.parent = parent;
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    if (index === -1) parent.children.push(node);
    else parent.children.splice(index, 0, node);
  };
  const renderer = createRenderer<HostNode, HostNode>({
    createElement: (type) => hostNode(type),
    createText: (text) => hostNode("text", text),
    createComment: (text) => hostNode("comment", text),
    setText: (node, text) => {
      node.text = text;
    },
    setElementText: (node, text) => {
      node.text = text;
      node.children = [];
    },
    insert,
    remove: detach,
    patchProp: (node, key, _previous, value) => {
      node.props[key as string] = value;
    },
    parentNode: (node) => node.parent,
    nextSibling: (node) => {
      if (!node.parent) return null;
      return node.parent.children[node.parent.children.indexOf(node) + 1] ?? null;
    },
    querySelector: () => body,
    insertStaticContent: (content, parent, anchor) => {
      const node = hostNode("static", content);
      insert(node, parent, anchor);
      return [node, node];
    },
  });
  const app: App = renderer.createApp(component, props);
  app.mount(root);
  await nextTick();
  const findByClass = (className: string) =>
    [...flatten(root), ...flatten(body)].find((node) =>
      node.props.class?.toString().split(" ").includes(className),
    );
  return {
    app,
    byClass: findByClass,
    requireByClass(className: string) {
      const node = findByClass(className);
      if (!node) throw new Error(`Missing .${className}`);
      return node;
    },
    descendants(node: HostNode) {
      return flatten(node);
    },
    nodes() {
      return [...flatten(root), ...flatten(body)];
    },
    textOf,
    tick: nextTick,
  };
}
