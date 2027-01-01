import React from 'react';
import { Text } from 'react-native';
import { c } from '../ui/kit';

/** Catches render errors in a section so a bug shows a message instead of closing the whole app. */
export class SafeBoundary extends React.Component<{ what: string; children: React.ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <Text style={{ color: c.warn }} selectable>
          {this.props.what} hit an error: {this.state.error.message}. Please report this text.
        </Text>
      );
    }
    return this.props.children;
  }
}
