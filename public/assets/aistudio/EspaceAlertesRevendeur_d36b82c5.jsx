import CampagnesRevendeur from "./CampagnesRevendeur.jsx";
import VouchersRevendeur from "./VouchersRevendeur.jsx";
import AlertesRevendeur from "./AlertesRevendeur.jsx";

export default function EspaceAlertesRevendeur(props) {
  return (
    <div>
      <CampagnesRevendeur />
      <VouchersRevendeur />
      <AlertesRevendeur {...props} />
    </div>
  );
}