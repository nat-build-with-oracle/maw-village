import { Component, Suspense, type ReactNode } from "react";

/**
 * One part of the scene, on its own feet. Whatever it waits for or stumbles
 * over stays inside it: the rest of the valley is drawn all the same. Without
 * this, one villager who suspends takes the whole field away.
 */
export class Part extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: unknown) { console.error("a part of the valley failed", error); }

  render() {
    return this.state.failed ? null : <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
