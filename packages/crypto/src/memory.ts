// Gestion segura de memoria volatil y sesiones de claves en cliente

/**
 * Sobrescribe con ceros todos los bytes de uno o varios buffers sensibles.
 */
export function zeroize(...buffers: Array<Uint8Array | null | undefined>): void {
  for (const buf of buffers) {
    if (buf) {
      buf.fill(0);
    }
  }
}

/**
 * Contenedor de sesion desbloqueada en memoria.
 * Permite descartar referencias y limpiar claves al bloquear la boveda.
 */
export class VaultKeySession {
  private userKey: CryptoKey | null = null;
  private privateKey: CryptoKey | null = null;
  private cacheMacKey: CryptoKey | null = null;
  private orgKeys = new Map<string, CryptoKey>();
  private unlockedAt: number | null = null;

  /**
   * Establece la clave de usuario y opcionalmente la clave privada RSA, clave HMAC de cache y claves de organizacion.
   */
  public unlock(params: {
    userKey: CryptoKey;
    privateKey?: CryptoKey | null;
    cacheMacKey?: CryptoKey | null;
    orgKeys?: Record<string, CryptoKey>;
  }): void {
    this.lock();
    this.userKey = params.userKey;
    this.privateKey = params.privateKey ?? null;
    this.cacheMacKey = params.cacheMacKey ?? null;
    if (params.orgKeys) {
      for (const [orgId, key] of Object.entries(params.orgKeys)) {
        this.orgKeys.set(orgId, key);
      }
    }
    this.unlockedAt = Date.now();
  }

  /**
   * Indica si la boveda se encuentra actualmente desbloqueada.
   */
  public isUnlocked(): boolean {
    return this.userKey !== null;
  }

  /**
   * Devuelve la marca temporal de desbloqueo o null si esta bloqueada.
   */
  public getUnlockedAt(): number | null {
    return this.unlockedAt;
  }

  /**
   * Obtiene la clave de usuario activa o lanza un error si la sesion esta bloqueada.
   */
  public requireUserKey(): CryptoKey {
    if (!this.userKey) {
      throw new Error("La boveda esta bloqueada; se requiere desbloquearla primero");
    }
    return this.userKey;
  }

  /**
   * Obtiene la clave privada RSA activa o null si no se cargo.
   */
  public getPrivateKey(): CryptoKey | null {
    return this.privateKey;
  }

  /**
   * Registra una clave de organizacion desenvuelta en la sesion actual.
   */
  public setOrgKey(orgId: string, key: CryptoKey): void {
    this.orgKeys.set(orgId, key);
  }

  /**
   * Obtiene la clave simetrica de una organizacion concreta.
   */
  public getOrgKey(orgId: string): CryptoKey | null {
    return this.orgKeys.get(orgId) ?? null;
  }

  /**
   * Obtiene la clave HMAC-SHA256 de sellado de cache local o null si no se cargo.
   */
  public getCacheMacKey(): CryptoKey | null {
    return this.cacheMacKey;
  }

  /**
   * Bloquea la sesion eliminando todas las referencias a CryptoKey en memoria.
   */
  public lock(): void {
    this.userKey = null;
    this.privateKey = null;
    this.cacheMacKey = null;
    this.orgKeys.clear();
    this.unlockedAt = null;
  }
}
