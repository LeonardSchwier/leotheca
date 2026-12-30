import { Component } from "preact";

type ViewerState = {
  viewer: typeof import("./PdfViewer") | null;
  failed: boolean;
};

export class DeferredPdfViewer extends Component<
  { path: string },
  ViewerState
> {
  state: ViewerState = { viewer: null, failed: false };
  private active = false;

  componentDidMount() {
    this.active = true;
    this.load();
  }

  componentWillUnmount() {
    this.active = false;
  }

  private load = () => {
    this.setState({ failed: false });
    void import("./PdfViewer").then(
      (viewer) => {
        if (this.active) this.setState({ viewer });
      },
      () => {
        if (this.active) this.setState({ failed: true });
      },
    );
  };

  render() {
    const { viewer, failed } = this.state;
    if (viewer) return <viewer.PdfViewer path={this.props.path} />;
    if (failed) {
      return (
        <div role="alert">
          <p>Couldn’t load the PDF viewer.</p>
          <button type="button" onClick={this.load}>
            Retry
          </button>
        </div>
      );
    }
    return <div role="status">Loading PDF…</div>;
  }
}
