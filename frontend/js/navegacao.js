const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
let services = [];
let token = sessionStorage.getItem('soundfier_token');
let currentUser = null;

function logout() {
    token = null;
    currentUser = null;

    sessionStorage.removeItem('soundfier_token');

    refreshAccount();
    page('inicio');
}

let solicitacaoPorVoz = false;
let vozInterrompida = false;
let reconhecimentoInterrupcao = false;

const titles = {
    inicio: ['Sua cidade, mais perto de você.', 'Encontre serviços, registre solicitações e acompanhe seus protocolos em um só lugar.'],
    servicos: ['Serviços disponíveis', 'Escolha o atendimento que você precisa.'],
    solicitar: ['Como podemos ajudar?', 'Registre sua solicitação de forma simples.'],
    historico: ['Meus pedidos', 'Acompanhe suas solicitações em um só lugar.'],
    conta: ['Minha conta', 'Entre ou crie seu cadastro para acessar seus pedidos.'],
    iptu: ['IPTU e imóveis', 'Consulte os dados dos seus imóveis.'],
};
function alertMsg(message) {
    $('#alert').textContent = message;
    $('#alert').classList.remove('hidden');
}
function page(name) {
    $$('.page').forEach(el => el.classList.toggle('hidden', el.id !== 'page-' + name));
    $$('.nav').forEach(el => el.classList.toggle('active', el.dataset.page === name));
    $('#page-title').textContent = titles[name][0];
    $('#page-subtitle').textContent = titles[name][1];
    $('#alert').classList.add('hidden');
    if (name === 'servicos' || name === 'solicitar') loadServices();
    if (name === 'iptu' && currentUser) loadImoveis();
    if (name === 'iptu' && !currentUser) alertMsg('Entre na sua conta para consultar seus imóveis.');
    if (name === 'solicitar' && currentUser) loadUnits();
    if (name === 'historico' && currentUser) loadHistory();
    if ((name === 'historico' || name === 'solicitar') && !currentUser) alertMsg('Entre ou crie uma conta em Minha conta para continuar.');
    window.scrollTo(0, 0);
}
$$('[data-page]').forEach(button => button.onclick = () => page(button.dataset.page));
$$('[data-go]').forEach(button => button.onclick = () => page(button.dataset.go));

async function api(endpoint, options = {}) {
    const headers = {...(options.headers || {})};
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch('/api/' + endpoint, {...options, headers});
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Error(data?.mensagem || 'Erro HTTP ' + response.status);
    return data;
}

function element(tag, text, className) {
    const el = document.createElement(tag);
    el.textContent = text ?? '';
    if (className) el.className = className;
    return el;
}

function refreshAccount() {
    $('#account-forms').classList.toggle('hidden', !!currentUser);
    $('#account-info').classList.toggle('hidden', !currentUser);
    $('#account-name').textContent = currentUser ? 'Olá, ' + currentUser.nome : '';
    $('#request-account-status').textContent = currentUser ? 'Solicitação em nome de ' + currentUser.nome : 'Entre na sua conta para registrar solicitações.';
    $('#history-account-status').textContent = currentUser ? 'Pedidos de ' + currentUser.nome : 'Entre na sua conta para consultar seus pedidos.';
    $('#submit-request').disabled = !currentUser;
}
$('#show-signup').onclick = () => {
    $('#login-area').classList.add('hidden');
    $('#signup-area').classList.remove('hidden');
};

$('#show-login').onclick = () => {
    $('#signup-area').classList.add('hidden');
    $('#login-area').classList.remove('hidden');
};

async function restoreSession() {
    if (token) {
        try { currentUser = await api('minha-conta'); }
        catch { token = null; sessionStorage.removeItem('soundfier_token'); }
    }
    refreshAccount();
}
$('#signup-form').onsubmit = async event => {
    event.preventDefault();
    const cpf = $('#signup-cpf').value.replace(/\D/g, '');
    try {
        const data = await api('cidadaos', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({
        cpf, nome:$('#signup-name').value.trim(), email:$('#signup-email').value.trim(),
        telefone:$('#signup-phone').value.trim(), senha:$('#signup-password').value
        })});
        $('#login-cpf').value = cpf;
        $('#signup-form').reset();
        $('#signup-area').classList.add('hidden');
        $('#login-area').classList.remove('hidden');
        alertMsg('Cadastro realizado! Agora entre com seu CPF e sua senha.');
        $('#login-password').focus();
    } catch(err) { alertMsg('Não foi possível cadastrar: ' + err.message); }
};
$('#login-form').onsubmit = async event => {
    event.preventDefault();
    try {
        const data = await api('login', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({
        cpf:$('#login-cpf').value.replace(/\D/g,''), senha:$('#login-password').value
        })});
        token = data.token;
        sessionStorage.setItem('soundfier_token', token);
        currentUser = data.cidadao;
        $('#login-form').reset();
        refreshAccount();
        page('inicio');
    } catch(err) { alertMsg('Não foi possível entrar: ' + err.message); }
};
$('#logout').onclick = () => {
    token = null;
    currentUser = null;
    sessionStorage.removeItem('soundfier_token');
    $('#history').replaceChildren();
    refreshAccount();
    page('inicio');
};

async function loadServices() {
    try {
        services = await api('servicos');
        $('#connection').textContent = '● Sistema disponível';
        $('#connection').classList.remove('bad');
        renderServices();
        const select = $('#service-select');
        const old = select.value;
        select.replaceChildren(new Option('Selecione um serviço', ''));
        services.forEach(service => select.add(new Option(service.nome, service.id_servico)));
        select.value = old;
    } catch(err) {
        $('#connection').textContent = '● Sistema indisponível';
        $('#connection').classList.add('bad');
        $('#services').replaceChildren(element('p', 'Não foi possível carregar os serviços.'));
        alertMsg('Não foi possível consultar os serviços: ' + err.message);
    }
}

function verificarAgendamento() {
    const servicoSelecionado = services.find(
        service => String(service.id_servico) === $('#service-select').value
    );

    const campos = $('#appointment-fields');

    if (!servicoSelecionado) {
        campos.classList.add('hidden');
        return;
    }

    const nome = servicoSelecionado.nome
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

    const descricaoLabel = document.querySelector('label[for="description"]');

    if (descricaoLabel) {
        descricaoLabel.textContent = nome === 'problemas publicos'
        ? 'Descreva o problema'
        : 'Descreva sua solicitação';
    }

    const precisaAgendar =
        nome.includes('consulta') ||
        nome.includes('agendamento');

    campos.classList.toggle('hidden', !precisaAgendar);

    if (precisaAgendar) {
        loadUnits();
    }
}

$('#service-select').addEventListener('change', verificarAgendamento);

async function loadUnits() {
    try {
        const units = await api('unidades');
        const select = $('#unit-select');

        select.replaceChildren(
            new Option('Selecione uma unidade', '')
        );

        units.forEach(unit => {
            select.add(
                new Option(unit.nome, unit.id_unidade)
            );
        });

        return units;

    } catch (err) {
        alertMsg('Não foi possível carregar as unidades: ' + err.message);
    }
}

async function loadAvailableTimes() {
  console.log('A função loadAvailableTimes foi chamada!');

    const unidade = $('#unit-select').value;
    const data = $('#appointment-date').value;
    const horarioSelect = $('#appointment-time');

    horarioSelect.replaceChildren(
        new Option('Carregando horários...', '')
    );

    if (!unidade || !data) {
        horarioSelect.replaceChildren(
            new Option('Selecione a unidade e a data primeiro', '')
        );
        return [];
    }

    try {
        const horarios = await api(
            `agendamentos/disponiveis?id_unidade=${unidade}&data=${data}`
        );

        horarioSelect.replaceChildren(
            new Option('Selecione um horário', '')
        );

        horarios.forEach(horario => {
            horarioSelect.add(
                new Option(horario, horario)
            );
        });

        if (!horarios.length) {
            horarioSelect.replaceChildren(
                new Option('Não há horários disponíveis', '')
            );
        }

        return horarios;

    } catch (err) {
        horarioSelect.replaceChildren(
            new Option('Erro ao consultar horários', '')
        );
        alertMsg('Não foi possível consultar os horários: ' + err.message);
        return [];
    }
}

$('#appointment-date').addEventListener('change', loadAvailableTimes);

$('#unit-select').addEventListener('change', loadAvailableTimes);

function renderServices() {
    const box = $('#services');
    box.replaceChildren();
    const query = $('#search').value.toLowerCase();
    const filtered = services.filter(s => (s.nome + ' ' + (s.categoria || '') + ' ' + (s.descricao || '')).toLowerCase().includes(query));
    if (!filtered.length) { box.append(element('p','Nenhum serviço encontrado.')); return; }
    filtered.forEach(service => {
        const card = element('article', '', 'service');
        card.append(element('small', service.categoria || 'Serviço municipal'), element('strong',service.nome), element('p',service.descricao || ''));
        const button = element('button', 'Solicitar →');
        button.onclick = () => { page('solicitar'); $('#service-select').value = service.id_servico; };
        card.append(button);
        box.append(card);
    });
}
$('#search').oninput = renderServices;
$('#reload').onclick = loadServices;

$('#request-form').onsubmit = async event => {
    event.preventDefault();

    if (!currentUser) {
        page('conta');
        return;
    }

    const button = $('#submit-request');
    button.disabled = true;

    try {
        const id_servico = Number($('#service-select').value);

        if (!id_servico) {
            throw Error('Selecione um serviço.');
        }

        // Verificar se o serviço precisa de agendamento
        const servicoSelecionado = services.find(
            service => Number(service.id_servico) === id_servico
        );

        const nome = servicoSelecionado.nome
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        const precisaAgendar =
            nome.includes('consulta') ||
            nome.includes('agendamento');

        // Validar os dados do agendamento
        if (precisaAgendar) {
            if (!$('#unit-select').value) {
                throw Error('Selecione uma unidade.');
            }

            if (!$('#appointment-date').value) {
                throw Error('Selecione uma data.');
            }

            if (!$('#appointment-time').value) {
                throw Error('Selecione um horário.');
            }
        }

        const protocol = 'SF-' + Date.now() + '-' +
            Math.floor(Math.random() * 1000);

        // Primeiro: cadastrar a solicitação
        const data = await api('solicitacoes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id_servico,
                descricao: $('#description').value.trim(),
                numero_protocolo: protocol
            })
        });

        // Segundo: cadastrar o agendamento, se necessário
        if (precisaAgendar) {
          console.log('Enviando agendamento...');

            await api('agendamentos', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id_solicitacao: data.solicitacao.id_solicitacao,
                    id_unidade: Number($('#unit-select').value),
                    data_agendamento: $('#appointment-date').value,
                    horario: $('#appointment-time').value,
                    tipo_consulta: servicoSelecionado.nome
                })
            });
            console.log('Agendamento salvo com sucesso!');
        }

        const mensagem = precisaAgendar
            ? 'Solicitação e agendamento registrados com sucesso!'
            : 'Solicitação registrada com sucesso!';

        $('#protocol').replaceChildren(
            element('strong', mensagem),
            element('p', 'Protocolo: ' +
                (data.solicitacao?.numero_protocolo || protocol))
        );

        $('#protocol').classList.remove('hidden');
        $('#request-form').reset();
        verificarAgendamento();

    } catch (err) {
        alertMsg('Falha ao registrar: ' + err.message);
    } finally {
        button.disabled = !currentUser;
    }
};

async function loadImoveis() {
    const box = $('#imoveis-lista');

    box.replaceChildren(element('p', 'Consultando seus imóveis...'));

    try {
        const imoveis = await api('imoveis');

        box.replaceChildren();

        if (!imoveis.length) {
        box.append(element('p', 'Você ainda não possui imóveis cadastrados.'));
        return;
        }

        imoveis.forEach(imovel => {
        const card = element('div', '', 'imovel-card');

        const cabecalho = element('div', '', 'imovel-card-header');
        cabecalho.append(
            element('strong', 'Imóvel #' + imovel.id_imovel),
            element('span', imovel.situacao || 'Não informada', 'imovel-status')
        );

        const endereco = element(
            'h3',
            [imovel.logradouro, imovel.numero].filter(Boolean).join(', ')
        );

        const detalhes = element('div', '', 'imovel-detalhes');

        detalhes.append(
            element('p', 'Bairro: ' + (imovel.bairro || 'Não informado')),
            element('p', 'Cidade: ' + (imovel.cidade || 'Não informada')),
            element('p', 'CEP: ' + (imovel.cep || 'Não informado'))
        );

        const botaoEditar = element(
    'button',
    'Editar imóvel',
    'btn-editar-imovel'
    );

    botaoEditar.type = 'button';

    botaoEditar.addEventListener('click', async () => {
    const logradouro = prompt('Rua / Logradouro:', imovel.logradouro);
    if (logradouro === null) return;

    const numero = prompt('Número:', imovel.numero);
    if (numero === null) return;

    const bairro = prompt('Bairro:', imovel.bairro);
    if (bairro === null) return;

    const cidade = prompt('Cidade:', imovel.cidade);
    if (cidade === null) return;

    const cep = prompt('CEP:', imovel.cep);
    if (cep === null) return;

    const dados = {
        logradouro: logradouro.trim(),
        numero: numero.trim(),
        bairro: bairro.trim(),
        cidade: cidade.trim(),
        cep: cep.trim()
    };

    if (Object.values(dados).some(valor => !valor)) {
        alertMsg('Preencha todos os campos.');
        return;
    }

    try {
        await api('imoveis/' + imovel.id_imovel, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(dados)
        });

        alertMsg('Imóvel atualizado com sucesso!');
        loadImoveis();

    } catch (erro) {
        alertMsg('Erro ao editar imóvel: ' + erro.message);
    }
});

      const botaoRemover = element(
        'button',
        'Remover imóvel',
        'bnt-remover-imovel'
      );

      botaoRemover.type = 'button';

      botaoRemover.addEventListener('click', async () => {
        const confirmar = confirm(
            'Tem certeza de que deseja remover este imóvel?'
        );

        if (!confirmar) return;

        try {
            await api('imoveis/' + imovel.id_imovel, {
                method: 'DELETE'
            });
            alertMsg('Imóvel removido com sucesso!');
            loadImoveis();

        } catch (erro) {
            alertMsg('Erro ao remover imóvel: ' + erro.message);
        }
      });
 
      card.append(cabecalho, endereco, detalhes, botaoEditar, botaoRemover); 
      box.append(card);
    });

  } catch (erro) {
    box.replaceChildren(
      element('p', 'Não foi possível consultar seus imóveis: ' + erro.message)
    );
  }
}

async function loadHistory() {
    const box = $('#history');

    if (!currentUser) {
        box.replaceChildren();
        return;
    }

    box.replaceChildren(element('p', 'Consultando...'));

    try {
        const rows = await api('solicitacoes');
        const agendamentos = await api('agendamentos');
        const feedbacks = await api('feedbacks');

        box.replaceChildren();

        if (!rows.length) {
            box.append(element('p', 'Você ainda não possui solicitações.'));
            return;
        }

        rows.forEach(request => {
            const item = element('div', '', 'history-item');

            const name = services.find(
                s => Number(s.id_servico) === Number(request.id_servico)
            )?.nome || 'Serviço #' + request.id_servico;

            item.append(
                element('small', 'Protocolo: ' + request.numero_protocolo),
                element('strong', name),
                element('p', 'Status: ' + (request.status || 'Pendente')),
                element('p', request.descricao || 'Sem descrição')
            );

// Cancelar solicitação somente de Iluminação pública
            const statusAtual = String(request.status || 'Pendente')
                .trim()
                .toLowerCase();

                if (
                    name.toLowerCase() === 'problemas públicos' &&
                    ['pendente', 'em andamento'].includes(statusAtual)
                ) {
                    const cancelarSolicitacaoBtn = element(
                        'button',
                        'Cancelar solicitação',
                        'small-btn'
                    );

                    cancelarSolicitacaoBtn.type = 'button';

                    cancelarSolicitacaoBtn.addEventListener('click', async () => {
                        if (!confirm('Deseja realmente cancelar esta solicitação?')) {
                            return;
                        }

                        cancelarSolicitacaoBtn.disabled = true;

                        try {
                            const resultado = await api(
                                `solicitacoes/${request.id_solicitacao}/cancelar`,
                                { method: 'PATCH' }
                            );

                            alertMsg(resultado.mensagem);
                            await loadHistory();

                        } catch (err) {
                            alertMsg('Erro ao cancelar: ' + err.message);
                            cancelarSolicitacaoBtn.disabled = false;
                        }
                    });

                    item.append(cancelarSolicitacaoBtn);
            }

            const relacionados = agendamentos.filter(
                a => Number(a.id_solicitacao) === Number(request.id_solicitacao)
            );

            relacionados.forEach(agendamento => {
                const data = String(agendamento.data_agendamento)
                    .slice(0, 10)
                    .split('-')
                    .reverse()
                    .join('/');

                const horario = String(agendamento.horario).slice(0, 5);

                item.append(
                    element('strong', 'Dados do agendamento'),
                    element('p', 'Unidade: ' + agendamento.unidade),
                    element('p', 'Data: ' + data),
                    element('p', 'Horário: ' + horario),
                    element('p', 'Status do agendamento: ' + agendamento.status_agendamento)
                );

                // Mostrar botão somente para agendamentos ativos
                if (
                    String(agendamento.status_agendamento).toLowerCase() === 'agendado' &&
                    !['concluído', 'concluído', 'atentido'].includes(
                        String(request.status || '').toLowerCase() 
                    ) 
                ) {
                    const cancelar = element('button', 'Cancelar agendamento', 'small-btn');
                    cancelar.type = 'button';

                    cancelar.addEventListener('click', async () => {
                        if (!confirm('Deseja realmente cancelar este agendamento?')) {
                            return;
                        }

                        cancelar.disabled = true;

                        try {
                            const resultado = await api(
                                `agendamentos/${agendamento.id_agendamento}/cancelar`,
                                { method: 'PATCH' }
                            );

                            alertMsg(resultado.mensagem);
                            await loadHistory();

                        } catch (err) {
                            alertMsg('Erro ao cancelar: ' + err.message);
                            cancelar.disabled = false;
                        }
                    });

                    item.append(cancelar);
                }
            });

            if ( 
                ['concluído', 'concluido', 'atendido'].includes(
                String(request.status || '').toLowerCase()
                ) &&
                !feedbacks.some(feedback =>
                    Number(feedback.id_solicitacao) === Number(request.id_solicitacao)
                ) 
            ) {
                const titulo = element('strong', 'Avalie este atendimento');

                const nota = document.createElement('select');
                nota.innerHTML = `
                    <option value="">Escolha uma nota</option>
                    <option value="1">1 - Muito ruim</option>
                    <option value="2">2 - Ruim</option>
                    <option value="3">3 - Regular</option>
                    <option value="4">4 - Bom</option>
                    <option value="5">5 - Muito bom</option>
                `;

                const comentario = document.createElement('textarea');
                comentario.placeholder = 'Deixe seu comentário (opcional)';

                const avaliar = element('button', 'Enviar avaliação', 'small-btn');
                avaliar.type = 'button';

                avaliar.addEventListener('click', async () => {
                    if (!nota.value) {
                        alertMsg('Escolha uma nota antes de enviar.');
                        return;
                    }

                    avaliar.disabled = true;

                    try {
                        const resultado = await api('feedbacks', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                id_solicitacao: request.id_solicitacao,
                                nota: Number(nota.value),
                                comentario: comentario.value
                            })
                        });

                        alertMsg(resultado.mensagem);
                        await loadHistory();

                    } catch (err) {
                        alertMsg('Erro ao enviar avaliação: ' + err.message);
                        avaliar.disabled = false;
                    }
                });

                item.append(titulo, nota, comentario, avaliar);
            }
            box.append(item);
        });

    } catch (err) {
        box.replaceChildren(
            element('p', 'Não foi possível consultar: ' + err.message)
        );
    }
}

$('#contrast').onclick = () => document.body.classList.toggle('contrast');
let fontSize = 16;
$('#font').onclick = () => { fontSize = fontSize >= 20 ? 16 : fontSize + 2; document.documentElement.style.fontSize = fontSize + 'px'; };

function converterDataFalada(resposta) {
    const numeros = resposta.match(/\d+/g);

    if (!numeros || numeros.length < 3) {
        return null;
    }
    const [dia, mes, ano] = numeros.map(Number);
    const data = new Date(ano, mes -1, dia);
    if (
        data.getFullYear() !== ano ||
        data.getMonth() !== mes -1 ||
        data.getDate() !==dia
    ) {
        return null;
    }
    return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function converterHorarioFalado(resposta) {
    const texto = resposta.toLowerCase().trim();

    const numeros = texto.match(/\d+/g);

        if (numeros) {
            let hora = Number(numeros[0]);
            let minuto = numeros.length > 1 ? Number(numeros[1]) : 0;

            if (hora <= 23 && minuto <= 59) {
                return `${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
            }
        }

        const horas = {
            'oito': 8, 'nove': 9, 'dez': 10, 'onze': 11
        };

        for (const [nome, numero] of Object.entries(horas)) {
            if (texto.includes(nome)) {
                const minuto = texto.includes('meia') ? 30 : 0;
                return `${String(numero).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
            }
        }

    return null;
}

async function preencherAgendamentoPorVoz() {
    await falarMensagem('Vamos agendar sua consulta.');

    await falarMensagem('Qual é o motivo da consulta?');
    const motivo = await ouvirResposta();
    $('#description').value = motivo;


    await falarMensagem('Qual unidade de saúde você deseja?');
    const units = await loadUnits();
    let unidadeEscolhida = null;


    while (!unidadeEscolhida) {
        const respostaUnidade = (await ouvirResposta()).toLowerCase();

        unidadeEscolhida = units.find(unit =>
            unit.nome.toLowerCase().includes(respostaUnidade) ||
            respostaUnidade.includes(unit.nome.toLowerCase())
        );

        if (!unidadeEscolhida) {
            await falarMensagem('Não encontrei essa unidade. Diga novamente o nome da unidade.');
        }
    }

    $('#unit-select').value = unidadeEscolhida.id_unidade;

    await falarMensagem('Qual é a data desejada? Diga dia, mês e ano.');
    let respostaData = await ouvirResposta();
    let dataConvertida = converterDataFalada(respostaData);

    while (!dataConvertida) {
        await falarMensagem('Não consegui entender a data. Diga novamente dia, mês e ano.');
        respostaData = await ouvirResposta();
        dataConvertida = converterDataFalada(respostaData);
    }

    $('#appointment-date').value = dataConvertida;
    const horariosDisponiveis = await loadAvailableTimes();

    if (!horariosDisponiveis || horariosDisponiveis.length === 0) {
        await falarMensagem('Não há horários disponíveis para essa data. Vamos escolher outra data.');
        return;
    }

    await falarMensagem('Qual horário você prefere?');
    let respostaHorario = await ouvirResposta();
    let horarioConvertido = converterHorarioFalado(respostaHorario);

    let horarioEscolhido = horariosDisponiveis.find(horario =>
        horario === horarioConvertido
    );

    while (!horarioEscolhido) {
        await falarMensagem('Esse horário não está disponível. Escolha outro horário.');
        respostaHorario = await ouvirResposta();
        horarioConvertido = converterHorarioFalado(respostaHorario);

        horarioEscolhido = horariosDisponiveis.find(horario =>
            horario === horarioConvertido
        );
    }

    $('#appointment-time').value = horarioEscolhido;

    await falarMensagem('Sua consulta está pronta. Deseja confirmar a solicitação? Responda sim ou não.');

    const confirmaçao = (await ouvirResposta()).toLowerCase();

    if (confirmaçao.includes('sim')) {
        await falarMensagem('Confirmando sua solicitação.');
        $('#request-form').requestSubmit();
    } else {
        await falarMensagem('Tudo bem, Você pode corrigir os dados diretamente na tela.');
    }
}

async function preencherSolicitacaoPorVoz() {
    try {
        if (!currentUser) {
            await falarMensagem('Para registrar uma solicitação, primeiro você precisa entrar na sua conta.');
            page('conta');
            return;
        }

        await loadServices();

        await falarMensagem('Vamos registrar uma nova solicitação. Qual serviço você deseja solicitar?');

        let servicoEscolhido = null;

        while (!servicoEscolhido) {
            const resposta = (await ouvirResposta())
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .trim();

            servicoEscolhido = services.find(servico => {
                const nome = servico.nome.toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '');

                return nome.includes(resposta) || resposta.includes(nome);
            });

            if (!servicoEscolhido) {
                await falarMensagem('Não encontrei esse serviço. Diga novamente o nome do serviço desejado.');
            }
        }

        $('#service-select').value = servicoEscolhido.id_servico;
        $('#service-select').dispatchEvent(new Event('change'));

        const nome = servicoEscolhido.nome.toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        if (nome.includes('consulta') || nome.includes('agendamento')) {
            await preencherAgendamentoPorVoz();
            return;
        }

        if (nome === 'problemas publicos') {
            await preencherProblemaPublicoPorVoz();
            return;
        }

        await falarMensagem('Descreva o que você precisa solicitar.');

        let descricao = '';

        while (!descricao.trim()) {
            descricao = (await ouvirResposta()).trim();

            if (!descricao) {
                await falarMensagem('Não consegui entender. Pode repetir, por favor?');
            }
        }

        $('#description').value = descricao;

        await falarMensagem(`Você escolheu ${servicoEscolhido.nome}. Sua solicitação é: ${descricao}. Deseja confirmar o registro? Diga sim ou não.`);

        const resposta = (await ouvirResposta())
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();

        if (resposta.includes('sim')) {
            await falarMensagem('Certo! Registrando sua solicitação.');
            $('#request-form').requestSubmit();
        } else {
            await falarMensagem('Tudo bem. Você pode corrigir as informações diretamente na tela.');
        }

    } catch (erro) {
        alertMsg('Não foi possível registrar por voz: ' + erro.message);
    }
}

async function preencherProblemaPublicoPorVoz() {
    try {
        await falarMensagem(
            'Qual problema público você deseja relatar? Conte o que aconteceu e onde está acontecendo.'
        );

        let descricao = '';

        while (!descricao.trim()) {
            descricao = (await ouvirResposta()).trim();

            if (!descricao) {
                await falarMensagem('Não consegui entender. Conte novamente qual é o problema.');
            }
        }

        $('#description').value = descricao;

        let confirmado = false;

        while (!confirmado) {
            await falarMensagem(
                `Você relatou: ${descricao}. ` +
                'Deseja confirmar e registrar essa solicitação? Diga sim ou não.'
            );

            const resposta = (await ouvirResposta())
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .trim();

            if (/\b(sim|confirmo|pode registrar)\b/.test(resposta)) {
                confirmado = true;
                await falarMensagem('Certo! Registrando sua solicitação.');
                $('#request-form').requestSubmit();
            } else if (/\b(nao|negativo)\b/.test(resposta)) {
                await falarMensagem('Tudo bem. Vamos registrar novamente. Qual é o problema?');
                descricao = (await ouvirResposta()).trim();
                $('#description').value = descricao;
            } else {
                await falarMensagem('Não entendi. Responda sim para confirmar ou não para tentar novamente.');
            }
        }

    } catch (erro) {
        alertMsg('Não foi possível registrar por voz: ' + erro.message);
    }
}


async function preencherImovelPorVoz() {
    try {
        const campos = [
            {
                nome: 'rua',
                pergunta: 'Qual é o nome da rua do imóvel?',
                seletor: '#imovel-logradouro'
            },
            {
                nome: 'número da casa',
                pergunta: 'Qual é o número da casa?',
                seletor: '#imovel-numero'
            },
            {
                nome: 'bairro',
                pergunta: 'Qual é o bairro?',
                seletor: '#imovel-bairro'
            },
            {
                nome: 'cidade',
                pergunta: 'Em qual cidade fica o imóvel?',
                seletor: '#imovel-cidade'
            },
            {
                nome: 'CEP',
                pergunta: 'Qual é o CEP do imóvel?',
                seletor: '#imovel-cep'
            }
        ];

        const normalizar = texto => texto
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();

        async function preencherCampo(campo) {
            let resposta = '';

            while (!resposta) {
                await falarMensagem(campo.pergunta);
                resposta = (await ouvirResposta()).trim();

                if (!resposta) {
                    await falarMensagem('Não consegui entender. Vamos tentar novamente.');
                }
            }

            $(campo.seletor).value = resposta;
        }

        // Coletar os cinco dados
        for (const campo of campos) {
            await preencherCampo(campo);
        }

        // Conferir e corrigir os dados
        let dadosCorretos = false;

        while (!dadosCorretos) {
            const resumo = campos.map(campo =>
                `${campo.nome}: ${$(campo.seletor).value}`
            ).join('. ');

            await falarMensagem(
                `Vamos conferir os dados do imóvel. ${resumo}. ` +
                'Existe algum erro? Responda sim ou não.'
            );

            const resposta = normalizar(await ouvirResposta());

            if (/\b(sim|existe|tem erro)\b/.test(resposta)) {
                await falarMensagem(
                    'Qual informação está incorreta? Diga rua, número, bairro, cidade ou CEP.'
                );

                let campoEscolhido = null;

                while (!campoEscolhido) {
                    const erro = normalizar(await ouvirResposta());

                    campoEscolhido = campos.find(campo =>
                        normalizar(campo.nome) === erro ||
                        erro.includes(normalizar(campo.nome))
                    );

                    if (!campoEscolhido) {
                        await falarMensagem(
                            'Não entendi. Diga rua, número, bairro, cidade ou CEP.'
                        );
                    }
                }

                await preencherCampo(campoEscolhido);

            } else if (/\b(nao|nenhum|nenhum erro|tudo certo)\b/.test(resposta)) {
                dadosCorretos = true;

            } else {
                await falarMensagem('Responda sim se houver algum erro ou não se estiver tudo correto.');
            }
        }

        // Confirmação final
        let confirmado = false;

        while (!confirmado) {
            await falarMensagem(
                'Todos os dados estão corretos. Posso confirmar o cadastro deste imóvel para consulta do IPTU? Responda sim ou não.'
            );

            const resposta = normalizar(await ouvirResposta());

            if (/\b(sim|pode|confirmo|confirmar)\b/.test(resposta)) {
                confirmado = true;
                await falarMensagem('Certo! Vou cadastrar os dados do imóvel.');
                $('#form-imovel').requestSubmit();

            } else if (/\b(nao|não|negativo)\b/.test(resposta)) {
                await falarMensagem('Tudo bem. Não vou enviar o cadastro. Você pode corrigir os dados na tela.');
                return;

            } else {
                await falarMensagem('Não entendi. Responda sim ou não.');
            }
        }

    } catch (erro) {
        alertMsg('Não foi possível preencher os dados por voz: ' + erro.message);
    }
}


async function cancelarAgendamentoPorVoz() {
    try {
        const agendamentos = await api('agendamentos');

        const disponiveis = agendamentos.filter(a => {
            const statusAgendamento = String(a.status_agendamento || '')
            .trim()
            .toLowerCase();

            const statusSolicitacao = String(a.status_solicitacao || '')
            .trim()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

            return (
                statusAgendamento === 'agendado' &&
                statusSolicitacao === 'pendente'
            );
        });

        if (!disponiveis.length) {
            await falarMensagem('Você não possui agendamentos disponíveis para cancelar.');
            return;
        }

        await falarMensagem(
            `Encontrei ${disponiveis.length} agendamentos.`
        );

        let escolhido = null;

        if (disponiveis.length === 1) {
            escolhido = disponiveis[0];

        } else {
            await falarMensagem('Vou informar seus agendamentos. Diga o número da opção que deseja cancelar.');

            for (let i = 0; i < disponiveis.length; i++) {
                const a = disponiveis[i];
                const data = String(a.data_agendamento).slice(0, 10)
                    .split('-').reverse().join('/');
                const horario = String(a.horario).slice(0, 5);

                await falarMensagem(
                    `Opção ${i + 1}. Consulta em ${data}, às ${horario}.`
                );
            }

            const resposta = await ouvirResposta();
            const numero = Number(
                resposta.replace(/\D/g, '')
            );

            if (!Number.isInteger(numero) || numero < 1 || numero > disponiveis.length) {
                await falarMensagem('Não consegui identificar a opção. Tente novamente pelo histórico.');
                return;
            }

            escolhido = disponiveis[numero - 1];
        }

        const data = String(escolhido.data_agendamento).slice(0, 10)
            .split('-').reverse().join('/');
        const horario = String(escolhido.horario).slice(0, 5);

        await falarMensagem(
            `Você deseja cancelar o agendamento do dia ${data}, às ${horario}? Responda sim ou não.`
        );

        const confirmacao = (await ouvirResposta())
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();

        if (!/\b(sim|confirmo|pode cancelar)\b/.test(confirmacao)) {
            await falarMensagem('Tudo bem. O agendamento não foi cancelado.');
            return;
        }

        const resultado = await api(
            `agendamentos/${escolhido.id_agendamento}/cancelar`,
            { method: 'PATCH' }
        );

        await falarMensagem(resultado.mensagem);
        await loadHistory();

    } catch (erro) {
        await falarMensagem('Não foi possível cancelar o agendamento: ' + erro.message);
    }
}

async function cancelarProblemaPublicoPorVoz() {
    try {
        const solicitacoes = await api('solicitacoes');

        const disponiveis = solicitacoes.filter(request => {
            const nomeServico = services.find(
                s => Number(s.id_servico) === Number(request.id_servico)
            )?.nome || '';

            const nomeNormalizado = nomeServico.trim().toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '');

            const status = String(request.status || '')
                .trim()
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '');

            return (
                nomeNormalizado === 'problemas publicos' &&
                ['pendente', 'em andamento'].includes(status)
            );
        });

        if (!disponiveis.length) {
            await falarMensagem('Você não possui problemas públicos disponíveis para cancelar.');
            return;
        }

        let escolhido = null;

        await falarMensagem(
            `Encontrei ${disponiveis.length} solicitações de problemas públicos.`
        );

        if (disponiveis.length === 1) {
            escolhido = disponiveis[0];
        } else {
            await falarMensagem('Vou informar as opções. Diga o número da solicitação que deseja cancelar.');

            for (let i = 0; i < disponiveis.length; i++) {
                await falarMensagem(`Opção ${i + 1}. ${disponiveis[i].descricao || 'Sem descrição'}.`);
            }

            for (let tentativa = 1; tentativa <= 3; tentativa++) {
                const resposta = (await ouvirResposta())
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .trim();

                const numerosPorExtenso = {
                    'um': 1,
                    'uma': 1,
                    'primeiro': 1,
                    'primeira': 1,
                    'dois': 2,
                    'duas': 2,
                    'segundo': 2,
                    'segunda': 2,
                    'tres': 3,
                    'terceiro': 3,
                    'terceira': 3,
                    'quatro': 4,
                    'quarto': 4,
                    'quarta': 4,
                    'cinco': 5,
                    'quinto': 5,
                    'quinta': 5
                };

                const numero = Number(resposta.match(/\d+/)?.[0]) ||
                    numerosPorExtenso[resposta];

                if (Number.isInteger(numero) && numero >= 1 && numero <= disponiveis.length) {
                    escolhido = disponiveis[numero - 1];
                    break;
                }

                if (tentativa < 3) {
                    await falarMensagem('Não entendi. Vou perguntar novamente. Diga o número da solicitação que deseja cancelar.');
                }
            }

            if (!escolhido) {
                await falarMensagem('Não consegui identificar sua escolha. Vamos tentar novamente mais tarde.');
                return;
            }
        }

        await falarMensagem(
            `Você deseja cancelar a solicitação: ${escolhido.descricao || 'Sem descrição'}? Responda sim ou não.`
        );

        const confirmacao = (await ouvirResposta())
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();

        if (!/\b(sim|confirmo|pode cancelar)\b/.test(confirmacao)) {
            await falarMensagem('Tudo bem. A solicitação não foi cancelada.');
            return;
        }

        const resultado = await api(
            `solicitacoes/${escolhido.id_solicitacao}/cancelar`,
            { method: 'PATCH' }
        );

        await falarMensagem(resultado.mensagem);
        await loadHistory();

    } catch (erro) {
        await falarMensagem('Não foi possível cancelar a solicitação: ' + erro.message);
    }
}



function falarMensagem(mensagem) {
    return new Promise(resolve => {

        if (vozInterrompida) {
            resolve();
            return;
        }

        const fala = new SpeechSynthesisUtterance(mensagem);
        fala.lang = 'pt-BR';

        const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (Speech) {
            reconhecimentoInterrupcao = new Speech();
            reconhecimentoInterrupcao.lang = 'pt-BR';
            reconhecimentoInterrupcao.continuous = true;
            reconhecimentoInterrupcao.interimResults = true;

            reconhecimentoInterrupcao.onresult = event => {
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const texto = event.results[i][0].transcript
                        .toLowerCase()
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '')
                        .trim();

                    if (/\b(pare|parar|cancelar|pode parar|para|silencio|nao quero mais)\b/.test(texto)) {
                        vozInterrompida = true;
                        window.speechSynthesis.cancel();

                        reconhecimentoInterrupcao.stop();
                        return;
                }
            }
        };

        reconhecimentoInterrupcao.onerror = () => {};

        try {
            reconhecimentoInterrupcao.start();
        } catch (erro) {}
    }

    const encerrar = () => {
        if (reconhecimentoInterrupcao) {
            reconhecimentoInterrupcao.stop();
            reconhecimentoInterrupcao = null;
        }

        resolve();
    };

    fala.onend = encerrar;
    fala.onerror = encerrar;

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(fala);
    });
}

function ouvirResposta() {
    return new Promise((resolve, reject) => {
        const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (!Speech) {
            reject(new Error('Seu navegador não suporta reconhecimento de voz.'));
            return;
        }

        const reconhecimento = new Speech();
        reconhecimento.lang = 'pt-BR';
        reconhecimento.onresult = event => {
            resolve(event.results[0][0].transcript);
        };

        reconhecimento.onerror = () => {
            reject(new Error('Não consegui entender sua resposta. Tente novamente.'));
        };

        reconhecimento.onend = () => {
            reject(new Error('Não ouvi sua resposta. Tente novamente.'));
        };

        reconhecimento.start();
    });
}

    async function iniciarCadastroPorVoz() {
        try {
            const normalizar = texto => texto.toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .trim();

            const limparEmail = texto => normalizar(texto)
                .replace(/\s+arroba\s+/g, '@')
                .replace(/\s+at\s+/g, '@')
                .replace(/\s+ponto\s+/g, '.')
                .replace(/\s+(underline|sublinhado)\s+/g, '_')
                .replace(/\s+(hifen|traco)\s+/g, '-')
                .replace(/\s/g, '');

            // CPF
            await falarMensagem('Agora diga os onze números do seu CPF.');

            let cpf = '';

            while (cpf.length !== 11) {
                const resposta = await ouvirResposta();
                cpf = resposta.replace(/\D/g, '');

                if (cpf.length !== 11) {
                    await falarMensagem('Não consegui identificar os onze números. Vamos tentar novamente. Diga seu CPF devagar.');
                }
            }

            $('#signup-cpf').value = cpf;

            // E-mail
            await falarMensagem('Qual é seu endereço de e-mail?');

            let email = '';

            while (!email.includes('@') || !email.split('@')[1]?.includes('.')) {
                const resposta = await ouvirResposta();
                email = limparEmail(resposta);

                if (!email.includes('@') || !email.split('@')[1]?.includes('.')) {
                    await falarMensagem('Não consegui identificar seu e-mail corretamente. Vamos tentar novamente.');
                }
            }

            $('#signup-email').value = email;

            // Telefone
            await falarMensagem('Qual é seu telefone? Se não tiver, diga não tenho.');
            let telefoneFalado = await ouvirResposta();
            let telefone = normalizar(telefoneFalado).includes('nao tenho')
                ? ''
                : telefoneFalado.replace(/\D/g, '');

            $('#signup-phone').value = telefone;

            // Conferência dos dados
            let confirmado = false;

            while (!confirmado) {
                const emailParaFalar = email
                    .replace('@', ' arroba ')
                    .replace(/\./g, ' ponto ');

                await falarMensagem(
                    `Vamos conferir seus dados. Seu nome é ${$('#signup-name').value}. ` +
                    `Seu CPF termina em ${$('#signup-cpf').value.slice(-4)}. ` +
                    `Seu e-mail é ${emailParaFalar}. ` +
                    `Seu telefone termina em ${telefone.slice(-4) || 'não informado'}. ` +
                    'As informações estão corretas? Diga sim ou não.'
                );

                const resposta = normalizar(await ouvirResposta());

                if (/\b(sim|correto|corretos|estao certos|esta certo)\b/.test(resposta)) {
                    confirmado = true;
                    break;
                }

                if (/\b(nao|errado|incorreto)\b/.test(resposta)) {
                    await falarMensagem('Sem problemas. Qual informação está incorreta? Diga nome, CPF, e-mail ou telefone.');

                    let campo = '';

                    while (!campo) {
                        const erro = normalizar(await ouvirResposta());

                        if (/\b(nome)\b/.test(erro)) campo = 'nome';
                        else if (/\b(cpf|documento)\b/.test(erro)) campo = 'cpf';
                        else if (/\b(email|correio)\b/.test(erro)) campo = 'email';
                        else if (/\b(telefone|celular)\b/.test(erro)) campo = 'telefone';
                        else await falarMensagem('Não entendi qual campo deseja corrigir. Diga nome, CPF, e-mail ou telefone.');
                    }

                    if (campo === 'nome') {
                        await falarMensagem('Diga novamente seu nome completo.');
                        nome = await ouvirResposta();
                        $('#signup-name').value = nome.trim();
                    }

                    if (campo === 'cpf') {
                        await falarMensagem('Diga novamente os onze números do seu CPF.');
                        let novoCpf = '';

                        while (novoCpf.length !== 11) {
                            novoCpf = (await ouvirResposta()).replace(/\D/g, '');

                            if (novoCpf.length !== 11) {
                                await falarMensagem('Não consegui identificar os onze números. Tente novamente.');
                            }
                        }

                        $('#signup-cpf').value = novoCpf;
                    }

                    if (campo === 'email') {
                        await falarMensagem('Diga novamente seu endereço de e-mail.');
                        let novoEmail = '';

                        while (!novoEmail.includes('@') || !novoEmail.split('@')[1]?.includes('.')) {
                            novoEmail = limparEmail(await ouvirResposta());

                            if (!novoEmail.includes('@') || !novoEmail.split('@')[1]?.includes('.')) {
                                await falarMensagem('Não consegui identificar seu e-mail. Vamos tentar novamente.');
                            }
                        }

                        email = novoEmail;
                        $('#signup-email').value = email;
                    }

                    if (campo === 'telefone') {
                        await falarMensagem('Diga novamente seu telefone. Se não tiver, diga não tenho.');
                        telefoneFalado = await ouvirResposta();

                        telefone = normalizar(telefoneFalado).includes('nao tenho')
                            ? ''
                            : telefoneFalado.replace(/\D/g, '');

                        $('#signup-phone').value = telefone;
                    }

                } else {
                    await falarMensagem('Por favor, responda sim se estiver correto ou não se precisar corrigir alguma informação.');
                }
            }

            // Senha digitada manualmente
            await falarMensagem('Pronto! Seus dados foram conferidos. Agora digite sua senha no campo indicado. Por segurança, não fale sua senha em voz alta.');

            $('#signup-password').focus();

            alertMsg('Dados conferidos! Digite sua senha e clique em Cadastrar.');

        } catch (erro) {
            alertMsg(erro.message);
        }
    }

    $('#speak').onclick = () => {
        vozInterrompida = false;

        const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    

    if (!Speech) {
        $('#speech-result').textContent = 'Seu navegador não suporta reconhecimento de voz.';
        return;
    }

    const recognition = new Speech();
    recognition.lang = 'pt-BR';

    recognition.onresult = async event => {
        const term = event.results[0][0].transcript;
        if (currentUser) {
            try {
                await api('interacoes', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        tipo_entrada: 'Voz',
                        comando_recebido: term,
                        resposta_sistema: 'Comando recebido pelo Soundfier.',
                        resultado: 'Comando processado.',
                        compreendida: true
                    })
                });
            } catch (err) {
                window.alert('Erro ao registrar interação: ' + err.message);
            }
        }

        const fala = term.toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

            // Cancelar problema público por voz
            if (/\b(cancelar|cancela|desmarcar|desmarque)\b/.test(fala) &&
                /\b(problema publico|problemas publicos|iluminacao publica)\b/.test(fala)) {

                if (!currentUser) {
                    page('conta');
                    await falarMensagem('Entre na sua conta para cancelar uma solicitação.');
                    return;
                }

                await falarMensagem('Vou consultar seus problemas públicos.');
                page('historico');
                await cancelarProblemaPublicoPorVoz();
                return;
            }

        $('#speech-result').textContent = 'Você disse: ' + term;

        // Ir para o início
        if (/\b(inicio|pagina inicial|tela inicial|home|voltar ao inicio)\b/.test(fala)) {
            page('inicio');
            return;
        }

        // cancelar agendamento
        if (/\b(cancelar|cancela|desmarcar|desmarque)\b/.test(fala) &&
            /\b(solicitcao|agendamento|agendamentos|consulta|consultas)\b/.test(fala)) {

                if (!currentUser) {
                    page('conta');
                    await falarMensagem('Entre na sua conta para cancelar um agendamento');
                    return;
                }

                await falarMensagem('Vou consultar seus agendamentos');
                page('historico');
                await cancelarAgendamentoPorVoz();
                return;
            }

        //acessar IPTU e imoveis
        if (/\b(quero acessar meu iptu|quero acessar meus imoveis|iptu|imovel|imoveis|meu imovel|meu iptu|IPTU|quero consultar meu iptu|quero solicitar meu iptu)\b/.test(fala)) {

            if (!currentUser) {
                page('conta');
                await falarMensagem('Para cadastrar seu imóvel e cunsultar seu IPTU, primeiro precisa entrar na sua conta.');
                return;
            }

            page('iptu');
            await falarMensagem('Você está na tela de IPTU e imóveis,');
            await preencherImovelPorVoz();
            return;
        }

        // Acompanhar solicitações
        if (/\b(acompanhar|historico|meus pedidos|minhas solicitacoes|andamento)\b/.test(fala)) {
            page('historico');
            return;
        }
        // Minha conta: cadastro e login
        // Criar conta
        if (/\b(quero criar uma conta|criar meu cadastro|me cadastrar|fazer cadastro|novo cadastro)\b/.test(fala)) {
            page('conta');

            if (!currentUser) {
                $('#signup-area').classList.remove('hidden');
                $('#login-area').classList.add('hidden');
                await falarMensagem('Vamos criar sua conta.');
                await iniciarCadastroPorVoz();
            }

            return;
        }

        // Sair da conta por comando de voz
        if (/\b(sair da minha conta|quero sair da conta|quero deslogar|quero sair da minha conta|encerrar minha conta)\b/.test(fala)) {
            if (currentUser) {
                await falarMensagem('Você deseja realmente sair da sua conta? Diga sim para confirmar ou não para cancelar.');

                const resposta = await ouvirResposta();

                if (/\b(sim|quero|confirmo)\b/.test(resposta)) {
                    logout();
                    await falarMensagem('Você saiu da sua conta. Voltando para o início.');
                } else {
                    await falarMensagem('Tudo bem. Você continua conectado à sua conta.');
                }
            } else {
                await falarMensagem('Você não está conectado a nenhuma conta.');
            }

            return;
        }

        // Entrar em uma conta já cadastrada
        if (/\b(ja tenho cadastro|ja tenho uma conta|quero entrar na minha conta|entrar na minha conta|acessar minha conta|fazer login|login|minha conta)\b/.test(fala)) {
            page('conta');
            await falarMensagem('Você deseja entrar na sua conta? Diga sim para confirmar ou não para cancelar.');

            const resposta = await ouvirResposta();

            if (/\b(sim|quero|confirmo|pode)\b/.test(resposta)) {
                page('conta');
                $('#signup-area').classList.add('hidden');
                $('#login-area').classList.remove('hidden');

                const cpf = $('#login-cpf').value.replace(/\D/g, '');
                const senha = $('#login-password').value;

                if (!cpf || !senha) {
                    await falarMensagem('Para entrar na sua conta, preciso que o CPF e a senha estejam preenchidos.');
                    return;
                }

                $('#login-form').requestSubmit();
                await falarMensagem('Estou entranto na sua conta. Aguarde um momento.');
            } else {
                await falarMensagem('Tudo bem. Você pode entrar na sua conta manualmente.');
            }

            return;
        }

        // Nova solicitação
        if (/\b(quero fazer uma nova solicitacao|nova solicitacao|fazer solicitacao|registrar solicitacao|novo pedido)\b/.test(fala)) {
            page('solicitar');
            await falarMensagem('Você está na página de nova solicitação.');
            await preencherSolicitacaoPorVoz();
            return;
        }

        // Agendamentos e consultas
        if (/\b(quero fazer um agendamento|agendar|agendamento|marcar consulta|marcar atendimento|quero marcar uma consulta)\b/.test(fala)) {
            solicitacaoPorVoz = true;
            await loadServices();
            page('solicitar');

            const servico = services.find(s => {
                const nome = s.nome.toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '');

                return nome.includes('consulta') || nome.includes('agendamento');
            });

            if (servico) {
                $('#service-select').value = servico.id_servico;

                $('#service-select').dispatchEvent(new Event('change'));

                if (currentUser) {
                    await preencherAgendamentoPorVoz();
                }
            }

            return;
        }


        // Problemas públicos por voz
        if (/\b(problemas publicos|problema publico|reclamacao|buraco|iluminacao|poste apagado|bueiro|calcada)\b/.test(fala)) {
            await loadServices();
            page('solicitar');

            const servico = services.find(s =>
                s.nome.toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '') === 'problemas publicos'
            );

            if (!servico) {
                await falarMensagem('O serviço de problemas públicos não está disponível.');
                return;
            }

            if (!currentUser) {
                await falarMensagem('Entre na sua conta para registrar um problema público.');
                page('conta');
                return;
            }

            $('#service-select').value = servico.id_servico;
            $('#service-select').dispatchEvent(new Event('change'));

            await preencherProblemaPublicoPorVoz();
            return;
        }

        // Pesquisar serviços
        const pesquisa = fala
            .replace(/\b(quero|preciso|gostaria|de|do|da|dos|das|um|uma|o|a|os|as|por favor|informacoes|informacao|sobre|consultar|pesquisar|buscar|procurar|servico|servicos|para|ver)\b/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        await loadServices();
        page('servicos');
        $('#search').value = pesquisa || term;
        renderServices();
    };

    recognition.onerror = () => {
        $('#speech-result').textContent = 'Não foi possível reconhecer sua fala.';
    };

    recognition.start();
    $('#speech-result').textContent = 'Ouvindo...';
    };
    
    $('#speak-float').onclick = () => $('#speak').click();

    $('#form-imovel').addEventListener('submit', async (event) => {
        event.preventDefault();

    const dados = {
        logradouro: $('#imovel-logradouro').value,
        numero: $('#imovel-numero').value,
        bairro: $('#imovel-bairro').value,
        cidade: $('#imovel-cidade').value,
        cep: $('#imovel-cep').value,
        situacao: 'Ativo'
    };

    try {
        await api('imoveis', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(dados)
        });

        alertMsg('Imóvel cadastrado com sucesso!');
        $('#form-imovel').reset();
        loadImoveis();

    } catch (erro) {
        alertMsg('Erro ao cadastrar imóvel: ' + erro.message);
    }
});

restoreSession();
loadServices();
