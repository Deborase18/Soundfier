const pool = require('../config/database');

// Cadastrar solicitação
async function cadastrarSolicitacao(req, res) {
    try {
        const {
            id_cidadao,
            id_servico,
            id_imovel,
            descricao,
            numero_protocolo
        } = req.body;

        if (!id_cidadao || !id_servico || !numero_protocolo) {
            return res.status(400).json({
                mensagem: 'Cidadão, serviço e número de protocolo são obrigatórios.'
            });
        }

        const resultado = await pool.query(
            `INSERT INTO solicitacao
            (id_cidadao, id_servico, id_imovel, descricao, numero_protocolo)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *`,
            [
                id_cidadao,
                id_servico,
                id_imovel || null,
                descricao || null,
                numero_protocolo
            ]
        );

        res.status(201).json({
            mensagem: 'Solicitação cadastrada com sucesso!',
            solicitacao: resultado.rows[0]
        });

    } catch (erro) {
        console.error(erro);

        if (erro.code === '23503') {
            return res.status(400).json({
                mensagem: 'O cidadão, serviço ou imóvel informado não existe.'
            });
        }

        if (erro.code === '23505') {
            return res.status(409).json({
                mensagem: 'Este número de protocolo já está cadastrado.'
            });
        }

        res.status(500).json({
            mensagem: 'Erro ao cadastrar solicitação.'
        });
    }
}

// Listar solicitações
async function listarSolicitacoes(req, res) {
    try {
        const resultado = await pool.query(
            `SELECT * FROM solicitacao
             ORDER BY id_solicitacao`
        );

        res.status(200).json(resultado.rows);

    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            mensagem: 'Erro ao listar solicitações.'
        });
    }
}

// status de solicitação
async function atualizarStatusSolicitacao(req, res) {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const statusPermitidos = [
            'Pendente',
            'Em andamento',
            'Concluído',
            'Cancelado'
        ];

        if (!statusPermitidos.includes(status)) {
            return res.status(400).json({
                mensagem: 'Status inválido.'
            });
        }

        const resultado = await pool.query(
            `UPDATE solicitacao
            SET status = $1
            WHERE id_solicitacao = $2
            RETURNING *`,
            [status, id]
        );

        if (resultado.rows.length === 0) {
            return res.status(400).json({
                mensagem: 'Solicitação não encontratada.'
            });
        }

        res.json({
            mensagem: 'Status atualizado com sucesso!.',
            solicitacao: resultado.rows[0]
        });

    } catch (erro) {
        console.error(erro);
        res.status(500).json({
            mensagem: 'Error ao atualizar.'
        });
    }
}

//cancelar solicitação
async function cancelarSolicitacao(req, res) {
    try {
        const { id } = req.params;

        const resultado = await pool.query(
            `UPDATE solicitacao
            SET status = 'Cancelado'
            WHERE id_solicitacao = $1
            AND id_cidadao = $2
            AND status IN ('Pendente', 'Em andamento')
            RETURNING *`,
            [id, req.citizenId]
        );

        if (resultado.rows.length === 0) {
            return res.status(400).json({
                mensagem: 'Solicitação não encontrada ou não pode mais ser cancelada.'
            });
        }

        res.json({
            mensagem: 'Solicitação cancelada com sucesso!',
            solicitacao: resultado.rows[0]
        });

    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            mensagem: 'Erro ao cancelar solicitação.'
        });
    }
    
}

module.exports = {
    cadastrarSolicitacao,
    listarSolicitacoes,
    atualizarStatusSolicitacao,
    cancelarSolicitacao
};
