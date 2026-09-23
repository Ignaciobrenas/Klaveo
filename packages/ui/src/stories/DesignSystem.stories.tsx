// Historias de referencia para Storybook del sistema de diseno de Klaveo
import React, { useState } from "react";
import { KeyRound } from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  EmptyState,
  Input,
  KlaveoLogo,
  PasswordField,
  SecretText,
} from "../index.js";

export default {
  title: "Klaveo/Sistema de diseno",
};

export const BotonesYEtiquetas = () => (
  <div className="flex flex-col gap-4 p-6 bg-bg text-text">
    <KlaveoLogo showWordmark />
    <div className="flex flex-wrap gap-2">
      <Button variant="primary">Guardar cambios</Button>
      <Button variant="secondary">Cancelar</Button>
      <Button variant="ghost">Accion secundaria</Button>
      <Button variant="danger">Eliminar definitivamente</Button>
      <Button loading>Sincronizando</Button>
    </div>
    <div className="flex flex-wrap gap-2">
      <Badge variant="primary">Activo</Badge>
      <Badge variant="warning">Falta 2FA</Badge>
      <Badge variant="danger">Revocado</Badge>
      <Badge variant="info">Auditor</Badge>
      <Badge variant="neutral">Invitado</Badge>
    </div>
  </div>
);

export const CamposYSecretos = () => {
  const [pass, setPass] = useState("Abeto-Esmeralda9-Bosque!");
  return (
    <div className="flex max-w-md flex-col gap-4 p-6 bg-bg text-text">
      <Input label="Correo electronico" type="email" defaultValue="ignacio@empresa.es" />
      <PasswordField
        label="Contraseña maestra"
        value={pass}
        onChange={(e) => setPass(e.target.value)}
        showStrength
      />
      <SecretText label="Clave API" value="klv_live_9834f21c8a91e30" />
      <Banner variant="warning" title="Politica de organizacion">
        La exportacion de la boveda esta restringida por el administrador.
      </Banner>
      <EmptyState
        icon={<KeyRound className="h-5 w-5" strokeWidth={1.5} />}
        title="Sin elementos en esta carpeta"
        description="Esta carpeta no tiene elementos. Crea el primero con Nuevo elemento."
        action={<Button>Nuevo elemento</Button>}
      />
    </div>
  );
};
