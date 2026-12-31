import { Component } from 'preact';

/**
 * Catches an unexpected error inside one part of the app, so the rest keeps working and nobody is left with a blank page.
 * It clears itself when the person opens another page. `quiet` parts simply disappear instead of showing a message.
 */
export class Safety extends Component {
  state = { error: null };

  componentDidCatch(error) {
    console.error(error);
    this.setState({ error });
  }

  componentDidUpdate(before) {
    if (this.state.error && before.page !== this.props.page) this.setState({ error: null });
  }

  render({ children, quiet }, { error }) {
    if (!error) return children;
    if (quiet) return null;
    return (
      <div class="card pad" role="alert">
        <h2>This page had a problem</h2>
        <p>Your saved work is safe. Try again, or open another page. If it keeps happening, send a screenshot of this to the Operations Director.</p>
        <p class="muted small">{String((error && error.message) || error).slice(0, 160)}</p>
        <button class="btn pri" onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
}
