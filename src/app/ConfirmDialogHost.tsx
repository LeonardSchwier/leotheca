import { Button, Dialog } from "@leonardschwier/leoforma";
import "../ui/overlayBackButton";
import { confirmRequest } from "./confirmDialog";

export function ConfirmDialogHost() {
  const request = confirmRequest.value;

  const settle = (confirmed: boolean) => {
    request?.resolve(confirmed);
    confirmRequest.value = null;
  };

  if (!request) return null;

  return (
    <Dialog
      role="alertdialog"
      size="sm"
      title={request.title}
      description={request.message}
      onDismiss={() => settle(false)}
      actions={
        <>
          <Button variant="secondary" onClick={() => settle(false)}>
            {request.cancelLabel}
          </Button>
          <Button
            variant={request.danger ? "danger" : "primary"}
            onClick={() => settle(true)}
          >
            {request.confirmLabel}
          </Button>
        </>
      }
    />
  );
}
