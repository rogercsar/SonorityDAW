import { supabase, isSupabaseConfigured } from './supabase';
import { UserInstrumentRecord, VstInspectionResult, UiSchema } from '../types/companion';

const USER_INSTRUMENTS_KEY = 'recdaw_user_instruments_local';

class UserInstrumentsService {
  /**
   * Busca todos os instrumentos e VSTs do usuário autenticado no Supabase
   * Com fallback local caso offline ou sem credenciais
   */
  async getUserInstruments(): Promise<UserInstrumentRecord[]> {
    if (isSupabaseConfigured) {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          const { data, error } = await supabase
            .from('user_instruments')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false });

          if (!error && data) {
            // Atualiza cache local
            this.saveLocalCache(data as UserInstrumentRecord[]);
            return data as UserInstrumentRecord[];
          }
        }
      } catch (err) {
        console.warn('Erro ao consultar user_instruments no Supabase:', err);
      }
    }

    // Fallback: Cache local
    return this.getLocalCache();
  }

  /**
   * Salva ou sincroniza um plugin/instrumento inspecionado no Supabase e no Storage
   */
  async syncInspectionToSupabase(
    inspection: VstInspectionResult,
    options?: { fileBlob?: Blob; customName?: string }
  ): Promise<UserInstrumentRecord> {
    const recordId = `inst_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    let storagePath: string | undefined;
    let storageUrl: string | undefined;

    let userId = 'local-user';

    if (isSupabaseConfigured) {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          userId = user.id;

          // Se fornecido um blob (ou arquivo), faz upload no bucket 'user-instruments'
          if (options?.fileBlob) {
            const fileName = inspection.file_name;
            const uploadKey = `${user.id}/${Date.now()}_${fileName}`;

            const { data: uploadData, error: uploadError } = await supabase.storage
              .from('user-instruments')
              .upload(uploadKey, options.fileBlob, {
                contentType: 'application/octet-stream',
                upsert: true,
              });

            if (!uploadError && uploadData) {
              storagePath = uploadKey;
              const { data: publicUrlData } = supabase.storage
                .from('user-instruments')
                .getPublicUrl(uploadKey);
              storageUrl = publicUrlData?.publicUrl;
            }
          }

          const record: Partial<UserInstrumentRecord> = {
            id: recordId,
            user_id: user.id,
            name: options?.customName || inspection.name,
            format: inspection.format,
            category: inspection.category,
            vendor: inspection.vendor,
            version: inspection.version,
            unique_id: inspection.unique_id,
            file_name: inspection.file_name,
            file_path: inspection.file_path,
            file_size_bytes: 0,
            storage_path: storagePath,
            storage_url: storageUrl,
            ui_schema: inspection.ui_schema,
            parameters: inspection.parameters,
            metadata: {
              inputs: inspection.inputs,
              outputs: inspection.outputs,
              parameter_count: inspection.parameter_count,
            },
            is_active: true,
          };

          const { data: inserted, error: insertError } = await supabase
            .from('user_instruments')
            .insert(record)
            .select()
            .single();

          if (!insertError && inserted) {
            const fullRecord = inserted as UserInstrumentRecord;
            this.addToLocalCache(fullRecord);
            return fullRecord;
          }
        }
      } catch (err) {
        console.warn('Erro ao sincronizar com Supabase:', err);
      }
    }

    // Cria registro local se não autenticado
    const localRecord: UserInstrumentRecord = {
      id: recordId,
      user_id: userId,
      name: options?.customName || inspection.name,
      format: inspection.format,
      category: inspection.category,
      vendor: inspection.vendor,
      version: inspection.version,
      unique_id: inspection.unique_id,
      file_name: inspection.file_name,
      file_path: inspection.file_path,
      file_size_bytes: 0,
      storage_path: storagePath,
      storage_url: storageUrl,
      ui_schema: inspection.ui_schema,
      parameters: inspection.parameters,
      metadata: {
        inputs: inspection.inputs,
        outputs: inspection.outputs,
        parameter_count: inspection.parameter_count,
      },
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    this.addToLocalCache(localRecord);
    return localRecord;
  }

  /**
   * Atualiza o ui_schema ou parâmetros do instrumento
   */
  async updateInstrument(
    id: string,
    updates: Partial<UserInstrumentRecord>
  ): Promise<boolean> {
    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase
          .from('user_instruments')
          .update({
            ...updates,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id);

        if (!error) {
          this.updateLocalCacheItem(id, updates);
          return true;
        }
      } catch (err) {
        console.warn('Erro ao atualizar user_instrument:', err);
      }
    }

    this.updateLocalCacheItem(id, updates);
    return true;
  }

  /**
   * Remove instrumento
   */
  async deleteInstrument(id: string): Promise<boolean> {
    if (isSupabaseConfigured) {
      try {
        await supabase.from('user_instruments').delete().eq('id', id);
      } catch (err) {
        console.warn('Erro ao remover user_instrument:', err);
      }
    }

    const current = this.getLocalCache().filter((i) => i.id !== id);
    this.saveLocalCache(current);
    return true;
  }

  private getLocalCache(): UserInstrumentRecord[] {
    try {
      const raw = localStorage.getItem(USER_INSTRUMENTS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return [];
  }

  private saveLocalCache(items: UserInstrumentRecord[]) {
    try {
      localStorage.setItem(USER_INSTRUMENTS_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }

  private addToLocalCache(item: UserInstrumentRecord) {
    const list = this.getLocalCache().filter((i) => i.id !== item.id);
    list.unshift(item);
    this.saveLocalCache(list);
  }

  private updateLocalCacheItem(id: string, updates: Partial<UserInstrumentRecord>) {
    const list = this.getLocalCache().map((i) => (i.id === id ? { ...i, ...updates } : i));
    this.saveLocalCache(list);
  }
}

export const userInstrumentsService = new UserInstrumentsService();
