import { useState } from 'react'
import { Dialog } from './Dialog'
import { Button } from './ui'
import { declineGuestImport, importGuestProgress, useGuestImportOffer } from '../state/store'

/**
 * Première connexion sur un appareil qui a une progression invitée : propose de l'importer dans le compte.
 * Fermer sans choisir = reposer la question plus tard ; « Non » = la garder en invité sur cet appareil.
 */
export function GuestImportDialog() {
  const offer = useGuestImportOffer()
  const [later, setLater] = useState(false)
  return (
    <Dialog open={offer && !later} onClose={() => setLater(true)} title="Progression trouvée sur cet appareil">
      <p>
        Tu as révisé sur cet appareil sans être connecté. Veux-tu ajouter cette progression (cartes, leçons, examens, brouillons MCS) à ton
        compte ? Elle sera alors disponible sur tous tes appareils.
      </p>
      <div className="mt-5 grid gap-2">
        <Button data-autofocus onClick={() => importGuestProgress()}>
          Importer ma progression de cet appareil dans mon compte
        </Button>
        <Button variant="ghost" onClick={() => declineGuestImport()}>
          Non, la garder en mode invité
        </Button>
      </div>
    </Dialog>
  )
}
